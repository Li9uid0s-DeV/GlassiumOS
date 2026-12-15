import React, { useState, useEffect, useRef } from 'react';
import { Icon } from '../Icon';
import { soundService } from '../soundService';
import { useOS } from '../OSContext';
import {
  auth,
  db,
  doc,
  setDoc,
  deleteDoc,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  where,
  serverTimestamp,
  OperationType,
  handleFirestoreError,
  onAuthStateChanged,
} from '../firebaseService';

interface ChatMessage {
  id: string;
  uid?: string;
  user: string;
  avatar: string;
  text: string;
  timestamp: number;
}

interface VoiceParticipant {
  uid: string;
  name: string;
  muted?: boolean;
  camOn?: boolean;
  screenSharing?: boolean;
  joinedAt: number;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export default function GlassiumChatApp() {
  const { user, openApp, language } = useOS();
  const isJa = language === 'ja';
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [activeChannel, setActiveChannel] = useState<'general' | 'random' | 'links' | 'voice' | 'video'>('general');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [chatError, setChatError] = useState('');

  // Voice / Video & WebRTC state
  const [isVoiceConnected, setIsVoiceConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isCamOn, setIsCamOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [speakingLevel, setSpeakingLevel] = useState(0);
  const [participants, setParticipants] = useState<VoiceParticipant[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const screenShareRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const peersRef = useRef<Record<string, RTCPeerConnection>>({});
  const handledSignalIdsRef = useRef<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setAuthUid(fbUser?.uid || null);
    });
    return () => unsub();
  }, []);

  const isTextChannel = activeChannel === 'general' || activeChannel === 'random' || activeChannel === 'links';
  const voiceRoomId = activeChannel === 'video' ? 'video-lounge' : 'general-voice';

  // Firestore Text Chat Sync (when authenticated)
  useEffect(() => {
    if (!isTextChannel) return;
    if (!authUid) {
      setMessages([]);
      return;
    }

    const path = `channels/${activeChannel}/messages`;
    const q = query(collection(db, 'channels', activeChannel, 'messages'), orderBy('timestamp', 'asc'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setChatError('');
        const msgs: ChatMessage[] = [];
        snapshot.forEach((d) => {
          msgs.push({ id: d.id, ...d.data() } as ChatMessage);
        });
        setMessages(msgs);
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
      },
      (err) => {
        console.warn('Firestore chat sync warning:', err);
        setChatError(isJa ? 'リアルタイム同期の接続を確認してください' : 'Check real-time sync connection');
      }
    );
    return () => unsubscribe();
    void path;
  }, [activeChannel, authUid, isJa, isTextChannel]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !auth.currentUser || !isTextChannel) return;
    const text = inputText.trim().slice(0, 2000);
    setInputText('');
    soundService.playClick();

    const newMsg = {
      uid: auth.currentUser.uid,
      user: (user?.name || auth.currentUser.displayName || 'Glassium User').slice(0, 80),
      avatar: (user?.avatar || 'avatar-1').slice(0, 80),
      text,
      timestamp: Date.now(),
    };

    const path = `channels/${activeChannel}/messages`;
    try {
      await addDoc(collection(db, 'channels', activeChannel, 'messages'), {
        ...newMsg,
        serverTime: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  // Cleanup WebRTC connections
  const disconnectVoice = async () => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    analyserRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    try {
      await audioContextRef.current?.close();
    } catch {
      // ignore
    }
    audioContextRef.current = null;

    Object.values(peersRef.current).forEach((pc) => pc.close());
    peersRef.current = {};
    handledSignalIdsRef.current.clear();
    setRemoteStreams({});

    if (auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'voiceRooms', voiceRoomId, 'participants', auth.currentUser.uid));
      } catch {
        // ignore cleanup
      }
    }

    setIsVoiceConnected(false);
    setIsCamOn(false);
    setIsScreenSharing(false);
    setSpeakingLevel(0);
  };

  useEffect(() => {
    return () => {
      void disconnectVoice();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Firestore WebRTC Signaling & Room Participants listener
  useEffect(() => {
    if (!isVoiceConnected || !authUid) return;

    const createPeer = (remoteUid: string, isInitiator: boolean) => {
      if (peersRef.current[remoteUid]) return peersRef.current[remoteUid];
      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current[remoteUid] = pc;

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.ontrack = (evt) => {
        const [stream] = evt.streams;
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [remoteUid]: stream }));
        }
      };

      pc.onicecandidate = async (evt) => {
        if (evt.candidate && auth.currentUser) {
          try {
            await addDoc(collection(db, 'voiceRooms', voiceRoomId, 'signals'), {
              fromUid: auth.currentUser.uid,
              toUid: remoteUid,
              type: 'candidate',
              payload: JSON.stringify(evt.candidate.toJSON()),
              createdAt: Date.now(),
            });
          } catch {
            // ignore
          }
        }
      };

      if (isInitiator) {
        void (async () => {
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            if (auth.currentUser) {
              await addDoc(collection(db, 'voiceRooms', voiceRoomId, 'signals'), {
                fromUid: auth.currentUser.uid,
                toUid: remoteUid,
                type: 'offer',
                payload: JSON.stringify(offer),
                createdAt: Date.now(),
              });
            }
          } catch {
            // ignore
          }
        })();
      }

      return pc;
    };

    const unsubParticipants = onSnapshot(
      collection(db, 'voiceRooms', voiceRoomId, 'participants'),
      (snap) => {
        const list: VoiceParticipant[] = [];
        snap.forEach((d) => list.push(d.data() as VoiceParticipant));
        setParticipants(list);

        list.forEach((p) => {
          if (p.uid !== authUid && authUid < p.uid && !peersRef.current[p.uid]) {
            createPeer(p.uid, true);
          }
        });
      }
    );

    const signalsQuery = query(
      collection(db, 'voiceRooms', voiceRoomId, 'signals'),
      where('toUid', '==', authUid),
      limit(50)
    );
    const unsubSignals = onSnapshot(signalsQuery, (snap) => {
      snap.forEach((d) => {
        if (handledSignalIdsRef.current.has(d.id)) return;
        handledSignalIdsRef.current.add(d.id);
        const sig = d.data() as { fromUid: string; type: 'offer' | 'answer' | 'candidate'; payload: string };
        const pc = createPeer(sig.fromUid, false);
        void (async () => {
          try {
            const parsed = JSON.parse(sig.payload);
            if (sig.type === 'offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(parsed));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (auth.currentUser) {
                await addDoc(collection(db, 'voiceRooms', voiceRoomId, 'signals'), {
                  fromUid: auth.currentUser.uid,
                  toUid: sig.fromUid,
                  type: 'answer',
                  payload: JSON.stringify(answer),
                  createdAt: Date.now(),
                });
              }
            } else if (sig.type === 'answer') {
              await pc.setRemoteDescription(new RTCSessionDescription(parsed));
            } else if (sig.type === 'candidate') {
              await pc.addIceCandidate(new RTCIceCandidate(parsed));
            }
            await deleteDoc(d.ref);
          } catch {
            // ignore signal mismatch
          }
        })();
      });
    });

    return () => {
      unsubParticipants();
      unsubSignals();
    };
  }, [authUid, isVoiceConnected, voiceRoomId]);

  const toggleVoiceConnect = async () => {
    if (!auth.currentUser) return;
    soundService.playOpen();
    if (isVoiceConnected) {
      await disconnectVoice();
      return;
    }

    let gotStream: MediaStream | null = null;
    try {
      gotStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: activeChannel === 'video',
      });
      localStreamRef.current = gotStream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = gotStream;
      }
      setIsCamOn(activeChannel === 'video' && gotStream.getVideoTracks().length > 0);

      // Web Audio speaking analyzer for glowing avatar ring
      const AudioContextClass =
        window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass && gotStream.getAudioTracks().length > 0) {
        const audioCtx = new AudioContextClass();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(gotStream);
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
          setSpeakingLevel(sum / dataArray.length);
          animFrameRef.current = requestAnimationFrame(checkVolume);
        };
        checkVolume();
      }
    } catch (err) {
      console.warn('Mic/Camera unavailable; connecting listener-only:', err);
    }

    try {
      await setDoc(doc(db, 'voiceRooms', voiceRoomId, 'participants', auth.currentUser.uid), {
        uid: auth.currentUser.uid,
        name: (user?.name || auth.currentUser.displayName || 'Glassium User').slice(0, 80),
        muted: false,
        camOn: Boolean(gotStream && gotStream.getVideoTracks().length > 0),
        screenSharing: false,
        joinedAt: Date.now(),
      });
      setIsVoiceConnected(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `voiceRooms/${voiceRoomId}/participants`);
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !nextMuted));
    }
    setIsMuted(nextMuted);
    soundService.playClick();
  };

  const toggleCam = () => {
    const nextCam = !isCamOn;
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = nextCam));
    }
    setIsCamOn(nextCam);
    soundService.playClick();
  };

  const toggleScreenShare = async () => {
    soundService.playClick();
    if (isScreenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setIsScreenSharing(false);
    } else {
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        screenStreamRef.current = screenStream;
        if (screenShareRef.current) {
          screenShareRef.current.srcObject = screenStream;
        }
        setIsScreenSharing(true);
        screenStream.getVideoTracks()[0].onended = () => setIsScreenSharing(false);
      } catch (err) {
        console.warn('Screen share cancelled:', err);
      }
    }
  };

  const renderMessageContent = (txt: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = txt.split(urlRegex);
    return parts.map((part, i) =>
      /^https?:\/\//i.test(part) ? (
        <button
          key={i}
          type="button"
          onClick={() => openApp('browser', { payload: { url: part } })}
          className="text-cyan-300 hover:underline font-medium break-all cursor-pointer"
        >
          {part}
        </button>
      ) : (
        <span key={i}>{part}</span>
      )
    );
  };

  return (
    <div className="h-full w-full flex bg-slate-950/80 text-white select-none overflow-hidden">
      {/* Discord-inspired Left Channel Sidebar */}
      <div className="w-60 bg-black/45 backdrop-blur-2xl border-r border-white/10 flex flex-col justify-between shrink-0">
        <div>
          <div className="h-14 px-4 flex items-center justify-between border-b border-white/10 font-bold text-sm tracking-tight text-cyan-300">
            <span>Glassium Hub</span>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                authUid ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {authUid ? (isJa ? 'クラウド同期' : 'Cloud Sync') : isJa ? 'ゲスト制限' : 'Guest Lock'}
            </span>
          </div>

          <div className="p-3 space-y-4">
            <div>
              <div className="text-[10px] font-bold text-white/50 uppercase tracking-widest px-2 mb-1.5">
                {isJa ? 'テキストチャンネル' : 'Text Channels'}
              </div>
              <div className="space-y-1">
                {[
                  { id: 'general' as const, name: 'general', icon: 'Hash' },
                  { id: 'random' as const, name: 'random', icon: 'Hash' },
                  { id: 'links' as const, name: 'links', icon: 'ExternalLink' },
                ].map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setActiveChannel(ch.id);
                      soundService.playClick();
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                      activeChannel === ch.id
                        ? 'bg-cyan-500/25 text-cyan-300 font-bold shadow-md'
                        : 'text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon name={ch.icon} size={15} />
                    <span>#{ch.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold text-white/50 uppercase tracking-widest px-2 mb-1.5">
                {isJa ? 'ボイス・ビデオ' : 'Voice & Video Rooms'}
              </div>
              <div className="space-y-1">
                {[
                  { id: 'voice' as const, name: isJa ? '一般ボイス' : 'General Voice', icon: 'Volume2' },
                  { id: 'video' as const, name: isJa ? 'ビデオラウンジ' : 'Video Lounge', icon: 'Video' },
                ].map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setActiveChannel(ch.id);
                      soundService.playClick();
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                      activeChannel === ch.id
                        ? 'bg-purple-500/25 text-purple-300 font-bold shadow-md'
                        : 'text-white/70 hover:bg-white/10 hover:text-white'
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
              <div className="text-xs font-bold truncate">{user?.name || (isJa ? 'ゲスト' : 'Guest User')}</div>
              <div className={`text-[10px] font-mono ${authUid ? 'text-emerald-400' : 'text-amber-300'}`}>
                {authUid
                  ? isJa
                    ? '認証済み'
                    : 'Authenticated'
                  : isJa
                    ? 'ゲストモード（閲覧専用）'
                    : 'Guest Mode (Read-Only)'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 bg-slate-900/40">
        {!authUid ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-3xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <Icon name="Lock" size={28} />
            </div>
            <div className="space-y-1 max-w-md">
              <h2 className="text-base font-bold text-white">
                {isJa ? 'クラウドログインが必要です' : 'Cloud Login Required'}
              </h2>
              <p className="text-xs text-white/65 leading-relaxed">
                {isJa
                  ? 'Glassium Chat のリアルタイムメッセージおよび WebRTC ボイス・ビデオ通話ルームは、Google またはメールアドレスでログインしたアカウント専用機能です。'
                  : 'Real-time messages and WebRTC voice/video rooms require signing in with a Google or email account.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-glassium-setup'))}
              className="px-5 py-2.5 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs shadow-lg transition cursor-pointer"
            >
              {isJa ? 'ログイン画面を開く' : 'Open Sign In'}
            </button>
          </div>
        ) : isTextChannel ? (
          <>
            <div className="h-14 px-6 flex items-center justify-between border-b border-white/10 bg-black/20 backdrop-blur-xl shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Icon name="Hash" size={18} className="text-cyan-400" />
                <span>{activeChannel}</span>
                <span className="text-xs text-white/40 font-normal">
                  | {isJa ? 'Firestore リアルタイム同期' : 'Firestore Real-Time Sync'}
                </span>
              </div>
              {chatError && <span className="text-[11px] text-amber-300">{chatError}</span>}
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {messages.length === 0 ? (
                <div className="text-center py-16 text-white/40 text-xs">
                  {isJa
                    ? `#${activeChannel} にはまだメッセージがありません。最初のメッセージを送信しましょう。`
                    : `No messages in #${activeChannel} yet. Send the first message!`}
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
                      <div className="text-xs text-white/90 bg-white/[0.04] p-3 rounded-2xl border border-white/10 leading-relaxed max-w-xl select-text">
                        {renderMessageContent(m.text)}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSendMessage} className="p-4 border-t border-white/10 bg-black/30 shrink-0">
              <div className="flex items-center gap-3 bg-white/10 rounded-2xl px-4 py-3 border border-white/15 focus-within:border-cyan-400">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={isJa ? `#${activeChannel} へメッセージを送信...` : `Message #${activeChannel}...`}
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
          /* WebRTC Voice / Video Lounge */
          <div className="flex-1 flex flex-col p-6 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-6">
              <div>
                <h2 className="text-lg font-bold text-purple-300">
                  {activeChannel === 'video'
                    ? isJa
                      ? 'ビデオラウンジ'
                      : 'Video Lounge'
                    : isJa
                      ? '一般ボイス'
                      : 'General Voice'}
                </h2>
                <p className="text-xs text-white/60">
                  {isJa
                    ? `WebRTC P2P (${Object.keys(remoteStreams).length + (isVoiceConnected ? 1 : 0)}人参加中)`
                    : `WebRTC P2P (${Object.keys(remoteStreams).length + (isVoiceConnected ? 1 : 0)} connected · STUN & Signaling)`}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleVoiceConnect}
                className={`px-6 py-2.5 rounded-2xl font-black text-xs shadow-lg transition cursor-pointer flex items-center gap-2 ${
                  isVoiceConnected ? 'bg-rose-500 hover:bg-rose-400 text-white' : 'bg-purple-600 hover:bg-purple-500 text-white'
                }`}
              >
                <Icon name={isVoiceConnected ? 'XCircle' : 'Mic'} size={16} />
                <span>
                  {isVoiceConnected
                    ? isJa
                      ? '退出する'
                      : 'Leave'
                    : isJa
                      ? '通話に参加'
                      : 'Join Voice'}
                </span>
              </button>
            </div>

            {/* Video / Participant Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 mb-6">
              <div
                className={`relative min-h-[200px] rounded-3xl bg-black/60 border overflow-hidden flex flex-col items-center justify-center p-4 transition-all ${
                  speakingLevel > 18
                    ? 'border-purple-400 ring-4 ring-purple-500/30 shadow-[0_0_30px_rgba(168,85,247,0.4)]'
                    : 'border-white/15'
                }`}
              >
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`absolute inset-0 w-full h-full object-cover ${isCamOn ? 'opacity-100' : 'opacity-0'}`}
                />
                {!isCamOn && (
                  <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-purple-600 to-cyan-500 flex items-center justify-center text-2xl font-black shadow-xl z-10">
                    {user?.name?.[0] || 'U'}
                  </div>
                )}
                <div className="absolute bottom-3 left-3 z-10 px-3 py-1 rounded-xl bg-black/60 backdrop-blur-md text-xs font-bold flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${isVoiceConnected ? 'bg-emerald-400 animate-ping' : 'bg-rose-400'}`} />
                  <span>{user?.name || (isJa ? '自分' : 'You')}</span>
                </div>
              </div>

              {Object.entries(remoteStreams).map(([peerUid, stream]) => {
                const info = participants.find((p) => p.uid === peerUid);
                return (
                  <div key={peerUid} className="relative min-h-[200px] rounded-3xl bg-black/60 border border-cyan-400/30 overflow-hidden flex items-center justify-center">
                    <video
                      autoPlay
                      playsInline
                      ref={(el) => {
                        if (el && el.srcObject !== stream) el.srcObject = stream;
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-3 left-3 px-3 py-1 rounded-xl bg-black/60 backdrop-blur-md text-xs font-bold">
                      {info?.name || (isJa ? '参加者' : 'Remote User')}
                    </div>
                  </div>
                );
              })}

              <div className="relative min-h-[200px] rounded-3xl bg-black/60 border border-white/15 overflow-hidden flex flex-col items-center justify-center p-4">
                <video
                  ref={screenShareRef}
                  autoPlay
                  playsInline
                  className={`absolute inset-0 w-full h-full object-contain ${isScreenSharing ? 'opacity-100' : 'opacity-0'}`}
                />
                {!isScreenSharing && (
                  <div className="text-center text-white/40 text-xs space-y-2">
                    <Icon name="Monitor" size={32} className="mx-auto text-white/30" />
                    <div>{isJa ? '画面共有はまだ開始されていません' : 'No active screen share'}</div>
                  </div>
                )}
                <div className="absolute bottom-3 left-3 z-10 px-3 py-1 rounded-xl bg-black/60 backdrop-blur-md text-xs font-bold">
                  {isJa ? '画面共有' : 'Screen Share'}
                </div>
              </div>
            </div>

            {isVoiceConnected && (
              <div className="flex items-center justify-center gap-4 py-3 px-6 rounded-2xl bg-black/50 backdrop-blur-xl border border-white/15 w-fit mx-auto shadow-2xl">
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`p-3 rounded-2xl transition cursor-pointer ${
                    isMuted ? 'bg-rose-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                  title={isMuted ? (isJa ? 'マイクON' : 'Unmute Mic') : isJa ? 'ミュート' : 'Mute Mic'}
                >
                  <Icon name={isMuted ? 'VolumeX' : 'Mic'} size={18} />
                </button>
                <button
                  type="button"
                  onClick={toggleCam}
                  className={`p-3 rounded-2xl transition cursor-pointer ${
                    !isCamOn ? 'bg-rose-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                  title={isCamOn ? (isJa ? 'カメラOFF' : 'Turn Camera Off') : isJa ? 'カメラON' : 'Turn Camera On'}
                >
                  <Icon name={isCamOn ? 'Camera' : 'EyeOff'} size={18} />
                </button>
                <button
                  type="button"
                  onClick={toggleScreenShare}
                  className={`p-3 rounded-2xl transition cursor-pointer ${
                    isScreenSharing ? 'bg-cyan-500 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                  title={isJa ? '画面共有' : 'Share Screen'}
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
