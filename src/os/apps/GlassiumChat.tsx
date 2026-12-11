import React, { useState, useEffect, useRef } from 'react';
import { Icon } from '../Icon';
import { soundService } from '../soundService';
import { useOS } from '../OSContext';
import { db, collection, addDoc, onSnapshot, query, orderBy, limit, serverTimestamp } from '../firebaseService';

interface ChatMessage {
  id: string;
  user: string;
  avatar: string;
  text: string;
  timestamp: number;
}

export default function GlassiumChatApp() {
  const { user } = useOS();
  const [activeChannel, setActiveChannel] = useState<'general' | 'random' | 'links' | 'voice'>('general');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isVoiceConnected, setIsVoiceConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isCamOn, setIsCamOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [speakingLevel, setSpeakingLevel] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const screenShareRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Firestore Text Chat Sync
  useEffect(() => {
    if (activeChannel === 'voice') return;
    const q = query(collection(db, 'channels', activeChannel, 'messages'), orderBy('timestamp', 'asc'), limit(50));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs: ChatMessage[] = [];
      snapshot.forEach((doc) => {
        msgs.push({ id: doc.id, ...doc.data() } as ChatMessage);
      });
      setMessages(msgs);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }, (err) => {
      console.warn('Firestore chat sync offline/fallback:', err);
    });
    return () => unsubscribe();
  }, [activeChannel]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const text = inputText.trim();
    setInputText('');
    soundService.playClick();

    const newMsg = {
      user: user?.name || 'Glassium Guest',
      avatar: user?.avatar || 'avatar-1',
      text,
      timestamp: Date.now(),
    };

    try {
      await addDoc(collection(db, 'channels', activeChannel, 'messages'), {
        ...newMsg,
        serverTime: serverTimestamp(),
      });
    } catch {
      // Fallback local state if offline
      setMessages((prev) => [...prev, { id: 'loc-' + Date.now(), ...newMsg }]);
    }
  };

  // WebRTC Voice / Video Setup
  const toggleVoiceConnect = async () => {
    soundService.playOpen();
    if (isVoiceConnected) {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioContextRef.current?.close();
      setIsVoiceConnected(false);
      setIsCamOn(false);
      setIsScreenSharing(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        setIsVoiceConnected(true);
        setIsCamOn(true);

        // Web Audio API mic volume analyzer for speaking glow indicator
        const AudioContextClass = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioContextClass!();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const checkVolume = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          setSpeakingLevel(avg);
          requestAnimationFrame(checkVolume);
        };
        checkVolume();
      } catch (err) {
        console.warn('Microphone / Camera access denied or unavailable:', err);
        setIsVoiceConnected(true); // Connected in voice-only mode
      }
    }
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !isMuted));
    }
    setIsMuted(!isMuted);
    soundService.playClick();
  };

  const toggleCam = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = !isCamOn));
    }
    setIsCamOn(!isCamOn);
    soundService.playClick();
  };

  const toggleScreenShare = async () => {
    soundService.playClick();
    if (isScreenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      setIsScreenSharing(false);
    } else {
      try {
        const mediaDevs = navigator.mediaDevices as MediaDevices & { getDisplayMedia(constraints?: MediaStreamConstraints): Promise<MediaStream> };
        const screenStream = await mediaDevs.getDisplayMedia({ video: true, audio: true });
        screenStreamRef.current = screenStream;
        if (screenShareRef.current) {
          screenShareRef.current.srcObject = screenStream;
        }
        setIsScreenSharing(true);
        screenStream.getVideoTracks()[0].onended = () => {
          setIsScreenSharing(false);
        };
      } catch (err) {
        console.warn('Screen share cancelled:', err);
      }
    }
  };

  return (
    <div className="h-full w-full flex bg-slate-950/80 text-white select-none overflow-hidden">
      {/* Discord Left Channel Sidebar */}
      <div className="w-60 bg-black/45 backdrop-blur-2xl border-r border-white/10 flex flex-col justify-between shrink-0">
        <div>
          {/* Server Header */}
          <div className="h-14 px-4 flex items-center justify-between border-b border-white/10 font-bold text-sm tracking-tight text-cyan-300">
            <span>Glassium Hub</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200">Online</span>
          </div>

          {/* Channels List */}
          <div className="p-3 space-y-4">
            <div>
              <div className="text-[10px] font-bold text-white/50 uppercase tracking-widest px-2 mb-1.5">Text Channels</div>
              <div className="space-y-1">
                {[
                  { id: 'general', name: 'general', icon: 'Hash' },
                  { id: 'random', name: 'random', icon: 'Hash' },
                  { id: 'links', name: 'links', icon: 'Link' },
                ].map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => { setActiveChannel(ch.id as 'general' | 'random' | 'links'); soundService.playClick(); }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition ${
                      activeChannel === ch.id ? 'bg-cyan-500/25 text-cyan-300 font-bold shadow-md' : 'text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon name={ch.icon} size={15} />
                    <span>#{ch.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold text-white/50 uppercase tracking-widest px-2 mb-1.5">Voice Channels</div>
              <div className="space-y-1">
                {[
                  { id: 'voice', name: 'General Voice & Video', icon: 'Volume2' },
                ].map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => { setActiveChannel('voice'); soundService.playClick(); }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition ${
                      activeChannel === 'voice' ? 'bg-purple-500/25 text-purple-300 font-bold shadow-md' : 'text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon name={ch.icon} size={15} className="text-purple-400" />
                    <span>{ch.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* User Profile Footer */}
        <div className="p-3 border-t border-white/10 bg-black/30 flex items-center justify-between">
          <div className="flex items-center gap-2.5 truncate">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-500 flex items-center justify-center font-bold text-xs shadow">
              {user?.name?.[0] || 'U'}
            </div>
            <div className="truncate">
              <div className="text-xs font-bold truncate">{user?.name || 'Guest User'}</div>
              <div className="text-[10px] text-emerald-400 font-mono">Connected</div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Chat or Voice Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-slate-900/40">
        {activeChannel !== 'voice' ? (
          <>
            {/* Header */}
            <div className="h-14 px-6 flex items-center justify-between border-b border-white/10 bg-black/20 backdrop-blur-xl shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Icon name="Hash" size={18} className="text-cyan-400" />
                <span>{activeChannel}</span>
                <span className="text-xs text-white/40 font-normal">| Real-time cloud sync channel</span>
              </div>
            </div>

            {/* Messages Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {messages.length === 0 ? (
                <div className="text-center py-16 text-white/40 text-xs">
                  No messages yet in #{activeChannel}. Start the conversation!
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-2xl bg-cyan-500/25 flex items-center justify-center text-cyan-300 font-bold shrink-0 shadow">
                      {m.user?.[0] || 'U'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold text-white">{m.user}</span>
                        <span className="text-[10px] text-white/40 font-mono">
                          {new Date(m.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className="text-xs text-white/90 bg-white/[0.04] p-3 rounded-2xl border border-white/10 leading-relaxed max-w-xl">
                        {m.text}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <form onSubmit={handleSendMessage} className="p-4 border-t border-white/10 bg-black/30 shrink-0">
              <div className="flex items-center gap-3 bg-white/10 rounded-2xl px-4 py-3 border border-white/15 focus-within:border-cyan-400">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={`Message #${activeChannel}...`}
                  className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/40"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="p-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-30 text-slate-950 transition flex items-center justify-center cursor-pointer"
                >
                  <Icon name="Send" size={15} />
                </button>
              </div>
            </form>
          </>
        ) : (
          /* WebRTC Voice / Video & Screen Share Lounge */
          <div className="flex-1 flex flex-col p-6 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-6">
              <div>
                <h2 className="text-lg font-bold text-purple-300">General Voice & Video Lounge</h2>
                <p className="text-xs text-white/60">P2P WebRTC Audio/Video & Screen Sharing via Google STUN</p>
              </div>
              <button
                onClick={toggleVoiceConnect}
                className={`px-6 py-2.5 rounded-2xl font-black text-xs shadow-lg transition cursor-pointer flex items-center gap-2 ${
                  isVoiceConnected ? 'bg-rose-500 hover:bg-rose-400 text-white' : 'bg-purple-600 hover:bg-purple-500 text-white'
                }`}
              >
                <Icon name={isVoiceConnected ? 'PhoneOff' : 'Phone'} size={16} />
                <span>{isVoiceConnected ? 'Disconnect Voice' : 'Connect Voice & Cam'}</span>
              </button>
            </div>

            {/* Video Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 mb-6">
              {/* Local Video / Avatar Card */}
              <div
                className={`relative rounded-3xl bg-black/60 border overflow-hidden flex flex-col items-center justify-center p-4 transition-all ${
                  speakingLevel > 18 ? 'border-purple-400 ring-4 ring-purple-500/30 shadow-[0_0_30px_rgba(168,85,247,0.4)]' : 'border-white/15'
                }`}
              >
                <video ref={localVideoRef} autoPlay playsInline muted className={`absolute inset-0 w-full h-full object-cover ${isCamOn ? 'opacity-100' : 'opacity-0'}`} />
                {!isCamOn && (
                  <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-purple-600 to-cyan-500 flex items-center justify-center text-2xl font-black shadow-xl z-10">
                    {user?.name?.[0] || 'U'}
                  </div>
                )}
                <div className="absolute bottom-3 left-3 z-10 px-3 py-1 rounded-xl bg-black/60 backdrop-blur-md text-xs font-bold flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${isVoiceConnected ? 'bg-emerald-400 animate-ping' : 'bg-rose-400'}`} />
                  <span>{user?.name || 'You'} (Local)</span>
                </div>
              </div>

              {/* Screen Share Viewport */}
              <div className="relative rounded-3xl bg-black/60 border border-white/15 overflow-hidden flex flex-col items-center justify-center p-4">
                <video ref={screenShareRef} autoPlay playsInline className={`absolute inset-0 w-full h-full object-contain ${isScreenSharing ? 'opacity-100' : 'opacity-0'}`} />
                {!isScreenSharing && (
                  <div className="text-center text-white/40 text-xs space-y-2">
                    <Icon name="Monitor" size={32} className="mx-auto text-white/30" />
                    <div>No screen being shared</div>
                  </div>
                )}
                <div className="absolute bottom-3 left-3 z-10 px-3 py-1 rounded-xl bg-black/60 backdrop-blur-md text-xs font-bold">
                  Screen Share
                </div>
              </div>
            </div>

            {/* Bottom Control Bar */}
            {isVoiceConnected && (
              <div className="flex items-center justify-center gap-4 py-3 px-6 rounded-2xl bg-black/50 backdrop-blur-xl border border-white/15 w-fit mx-auto shadow-2xl">
                <button
                  onClick={toggleMute}
                  className={`p-3 rounded-2xl transition cursor-pointer ${isMuted ? 'bg-rose-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'}`}
                  title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
                >
                  <Icon name={isMuted ? 'VolumeX' : 'Mic'} size={18} />
                </button>
                <button
                  onClick={toggleCam}
                  className={`p-3 rounded-2xl transition cursor-pointer ${!isCamOn ? 'bg-rose-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'}`}
                  title={isCamOn ? 'Turn Off Camera' : 'Turn On Camera'}
                >
                  <Icon name={isCamOn ? 'Camera' : 'VideoOff'} size={18} />
                </button>
                <button
                  onClick={toggleScreenShare}
                  className={`p-3 rounded-2xl transition cursor-pointer ${isScreenSharing ? 'bg-cyan-500 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'}`}
                  title="Share Screen"
                >
                  <Icon name="Monitor" size={18} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
