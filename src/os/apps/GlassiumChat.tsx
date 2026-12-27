import React, { useState, useEffect, useRef, useMemo } from 'react';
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
  getDocs,
  onSnapshot,
  query,
  orderBy,
  limit,
  startAfter,
  where,
  serverTimestamp,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithGoogleSmart,
  consumeRedirectSignInResult,
  ensureUserDocument,
  formatFirebaseAuthError,
  OperationType,
  handleFirestoreError,
  logFirestoreError,
  onAuthStateChanged,
  type FirebaseUser,
  type QueryDocumentSnapshot,
  type DocumentData,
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

const PAGE_SIZE = 50;

export default function GlassiumChatApp() {
  const { user, setUser, openApp, language, isMobileUI } = useOS();
  const isJa = language === 'ja';
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [authEmail, setAuthEmail] = useState<string>(() => auth.currentUser?.email || '');
  const [activeChannel, setActiveChannel] = useState<'general' | 'random' | 'links' | 'voice' | 'video'>('general');
  const [mobileChannelsOpen, setMobileChannelsOpen] = useState(false);

  // Latest-50 live messages + paginated older history
  const [latestMessages, setLatestMessages] = useState<ChatMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<ChatMessage[]>([]);
  const [oldestDoc, setOldestDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [chatError, setChatError] = useState('');

  // Dedicated In-App Login UI state
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<{ code: string; message: string } | null>(null);
  const [loginNotice, setLoginNotice] = useState('');
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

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
  const lastLatestIdRef = useRef<string | null>(null);
  const latestMessagesRef = useRef<ChatMessage[]>([]);
  const hasPagedOlderRef = useRef<boolean>(false);
  const channelSessionRef = useRef<number>(0);

  const hydrateSignedInUser = async (fbUser: FirebaseUser) => {
    setAuthUid(fbUser.uid);
    setAuthEmail(fbUser.email || '');
    setLoginError(null);
    try {
      const ensured = await ensureUserDocument(fbUser, {
        name: user?.name,
        avatar: user?.avatar,
        email: fbUser.email || user?.email,
      });
      const profile = ensured.data?.profile as
        | { name?: string; avatar?: string; email?: string; createdAt?: number }
        | undefined;
      if (profile?.name) {
        setUser({
          name: profile.name,
          avatar: profile.avatar || user?.avatar || 'avatar-1',
          email: profile.email || fbUser.email || user?.email,
          pin: user?.pin,
          password: user?.password,
          createdAt: profile.createdAt || user?.createdAt || Date.now(),
        });
      }
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setAuthUid(fbUser?.uid || null);
      setAuthEmail(fbUser?.email || '');
      if (fbUser) {
        setLoginError(null);
        setLoginNotice('');
      }
    });
    return () => unsub();
  }, []);

  // Catch result/error if returning from signInWithRedirect
  useEffect(() => {
    let active = true;
    void consumeRedirectSignInResult().then((res) => {
      if (!active) return;
      if (res.error) {
        setLoginError(formatFirebaseAuthError(res.error, isJa));
      } else if (res.user) {
        void hydrateSignedInUser(res.user);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isJa]);

  const handleGoogleLogin = async (preferRedirect = false) => {
    if (loginLoading) return;
    soundService.playClick();
    setLoginLoading(true);
    setLoginError(null);
    setLoginNotice(
      preferRedirect
        ? isJa
          ? 'Google ログインページへリダイレクトしています...'
          : 'Redirecting to Google Sign-In...'
        : ''
    );
    try {
      const res = await signInWithGoogleSmart({ preferRedirect });
      if (res.redirected) {
        setLoginNotice(
          isJa
            ? 'ポップアップが利用できないため、リダイレクト認証へ切り替えました...'
            : 'Popup unavailable — switching to redirect sign-in...'
        );
        return;
      }
      if (res.user) {
        await hydrateSignedInUser(res.user);
      }
    } catch (err) {
      setLoginNotice('');
      setLoginError(formatFirebaseAuthError(err, isJa));
    } finally {
      setLoginLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginLoading) return;
    const trimmedEmail = loginEmail.trim();
    if (!trimmedEmail || !loginPassword) {
      setLoginError({
        code: 'auth/missing-fields',
        message: isJa
          ? 'メールアドレスとパスワードを入力してください。'
          : 'Please enter both email address and password.',
      });
      return;
    }
    if (loginPassword.length < 6) {
      setLoginError({
        code: 'auth/weak-password',
        message: isJa
          ? 'パスワードは6文字以上で入力してください。'
          : 'Password must be at least 6 characters.',
      });
      return;
    }
    soundService.playClick();
    setLoginLoading(true);
    setLoginError(null);
    setLoginNotice('');
    try {
      const cred =
        emailMode === 'signup'
          ? await createUserWithEmailAndPassword(auth, trimmedEmail, loginPassword)
          : await signInWithEmailAndPassword(auth, trimmedEmail, loginPassword);
      if (cred.user) {
        await hydrateSignedInUser(cred.user);
      }
    } catch (err) {
      const formatted = formatFirebaseAuthError(err, isJa);
      if (formatted.code === 'auth/email-already-in-use') {
        setEmailMode('signin');
      }
      setLoginError(formatted);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSignOut = async () => {
    soundService.playClick();
    if (isVoiceConnected) {
      await disconnectVoice();
    }
    try {
      await signOut(auth);
      channelSessionRef.current += 1;
      latestMessagesRef.current = [];
      hasPagedOlderRef.current = false;
      setLatestMessages([]);
      setOlderMessages([]);
      setOldestDoc(null);
      setHasMoreOlder(false);
    } catch (err) {
      console.warn('Sign out failed:', err);
    }
  };

  const isTextChannel = activeChannel === 'general' || activeChannel === 'random' || activeChannel === 'links';
  const voiceRoomId = activeChannel === 'video' ? 'video-lounge' : 'general-voice';

  // Merge paginated older messages + live latest 50 messages in chronological ascending order
  const messages = useMemo(() => {
    const byId = new Map<string, ChatMessage>();
    for (const m of olderMessages) byId.set(m.id, m);
    for (const m of latestMessages) byId.set(m.id, m);
    return Array.from(byId.values()).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  }, [olderMessages, latestMessages]);

  // Firestore Text Chat Sync (desc + limit(50) -> reversed to ascending chronological order)
  useEffect(() => {
    const session = ++channelSessionRef.current;
    latestMessagesRef.current = [];
    hasPagedOlderRef.current = false;
    setOlderMessages([]);
    setOldestDoc(null);
    setHasMoreOlder(false);
    setSendError('');
    lastLatestIdRef.current = null;

    if (!isTextChannel) return;
    if (!authUid) {
      setLatestMessages([]);
      return;
    }

    const path = `channels/${activeChannel}/messages`;
    const q = query(
      collection(db, 'channels', activeChannel, 'messages'),
      orderBy('timestamp', 'desc'),
      limit(PAGE_SIZE)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (session !== channelSessionRef.current) return;
        setChatError('');
        const descMsgs: ChatMessage[] = [];
        snapshot.docs.forEach((d) => {
          descMsgs.push({ id: d.id, ...d.data() } as ChatMessage);
        });
        const ascMsgs = descMsgs.reverse();
        const prevLatest = latestMessagesRef.current;
        const lastSnapDoc = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;

        if (prevLatest.length > 0 && ascMsgs.length > 0) {
          const incomingIds = new Set(ascMsgs.map((m) => m.id));
          const hasOverlap = prevLatest.some((m) => incomingIds.has(m.id));
          const oldestIncomingTs = ascMsgs[0].timestamp || 0;

          if (hasOverlap) {
            // Preserve messages that slid off the tail of the live 50-item window so no gap opens
            // between latestMessages and olderMessages / oldestDoc.
            const slidOff = prevLatest.filter(
              (m) => !incomingIds.has(m.id) && (m.timestamp || 0) <= oldestIncomingTs
            );
            if (slidOff.length > 0) {
              setOlderMessages((prev) => {
                const map = new Map<string, ChatMessage>();
                for (const m of prev) map.set(m.id, m);
                for (const m of slidOff) map.set(m.id, m);
                return Array.from(map.values()).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
              });
            }
          } else if (!hasPagedOlderRef.current) {
            // Burst of >PAGE_SIZE new messages before user ever paged older:
            // re-anchor oldestDoc to the current window tail so Load Older fetches intermediate messages.
            setOlderMessages([]);
            setOldestDoc(lastSnapDoc);
          } else if (lastSnapDoc) {
            // Burst of >PAGE_SIZE messages while user already paged older:
            // preserve previous window and fetch one bounded bridge batch right after the new tail.
            setOlderMessages((prev) => {
              const map = new Map<string, ChatMessage>();
              for (const m of prev) map.set(m.id, m);
              for (const m of prevLatest) map.set(m.id, m);
              return Array.from(map.values()).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
            });
            const bridgeQuery = query(
              collection(db, 'channels', activeChannel, 'messages'),
              orderBy('timestamp', 'desc'),
              startAfter(lastSnapDoc),
              limit(PAGE_SIZE)
            );
            void getDocs(bridgeQuery)
              .then((bridgeSnap) => {
                if (session !== channelSessionRef.current || bridgeSnap.empty) return;
                const bridged: ChatMessage[] = [];
                bridgeSnap.docs.forEach((d) => {
                  bridged.push({ id: d.id, ...d.data() } as ChatMessage);
                });
                setOlderMessages((prev) => {
                  const map = new Map<string, ChatMessage>();
                  for (const m of prev) map.set(m.id, m);
                  for (const m of bridged) map.set(m.id, m);
                  return Array.from(map.values()).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
                });
              })
              .catch((err) => {
                logFirestoreError(err, OperationType.LIST, path);
              });
          }
        }

        latestMessagesRef.current = ascMsgs;
        setLatestMessages(ascMsgs);

        // Anchor initial pagination cursor when none is set yet
        setOldestDoc((prev) => prev ?? lastSnapDoc);
        if (snapshot.docs.length >= PAGE_SIZE) {
          setHasMoreOlder(true);
        }

        const newestId = ascMsgs.length > 0 ? ascMsgs[ascMsgs.length - 1].id : null;
        if (newestId && newestId !== lastLatestIdRef.current) {
          lastLatestIdRef.current = newestId;
          setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
        }
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, path);
        setChatError(
          isJa
            ? 'メッセージのリアルタイム同期に失敗しました。権限またはネットワークを確認してください。'
            : 'Failed to sync messages in real time. Check permissions or network connection.'
        );
      }
    );
    return () => unsubscribe();
  }, [activeChannel, authUid, isJa, isTextChannel]);

  const handleLoadOlderMessages = async () => {
    if (!authUid || !isTextChannel || !oldestDoc || loadingOlder) return;
    const session = channelSessionRef.current;
    hasPagedOlderRef.current = true;
    setLoadingOlder(true);
    const path = `channels/${activeChannel}/messages`;
    try {
      const olderQuery = query(
        collection(db, 'channels', activeChannel, 'messages'),
        orderBy('timestamp', 'desc'),
        startAfter(oldestDoc),
        limit(PAGE_SIZE)
      );
      const snap = await getDocs(olderQuery);
      if (session !== channelSessionRef.current) return;
      if (snap.empty) {
        setHasMoreOlder(false);
        return;
      }
      const batch: ChatMessage[] = [];
      snap.docs.forEach((d) => {
        batch.push({ id: d.id, ...d.data() } as ChatMessage);
      });
      setOlderMessages((prev) => {
        const map = new Map<string, ChatMessage>();
        for (const m of batch) map.set(m.id, m);
        for (const m of prev) map.set(m.id, m);
        return Array.from(map.values()).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      });
      setOldestDoc(snap.docs[snap.docs.length - 1]);
      setHasMoreOlder(snap.docs.length >= PAGE_SIZE);
    } catch (err) {
      if (session !== channelSessionRef.current) return;
      logFirestoreError(err, OperationType.LIST, path);
      setChatError(
        isJa ? '過去のメッセージの読み込みに失敗しました。' : 'Failed to load older messages.'
      );
    } finally {
      if (session === channelSessionRef.current) {
        setLoadingOlder(false);
      }
    }
  };

  const sendMessageNow = async () => {
    const rawDraftAtSend = inputText;
    if (!rawDraftAtSend.trim() || !auth.currentUser || !isTextChannel || isSending) return;
    const text = rawDraftAtSend.trim().slice(0, 2000);
    setIsSending(true);
    setSendError('');
    soundService.playClick();

    const rawAvatar = user?.avatar || auth.currentUser.photoURL || 'avatar-1';
    const safeAvatar =
      rawAvatar.startsWith('data:') || rawAvatar.length > 200 ? 'avatar-1' : rawAvatar;

    const newMsg = {
      uid: auth.currentUser.uid,
      user: (user?.name || auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || 'Glassium User').slice(0, 80),
      avatar: safeAvatar,
      text,
      timestamp: Date.now(),
    };

    const path = `channels/${activeChannel}/messages`;
    try {
      await addDoc(collection(db, 'channels', activeChannel, 'messages'), {
        ...newMsg,
        serverTime: serverTimestamp(),
      });
      // Remove only the sent portion; preserve any text the user typed or edited while sending
      setInputText((current) => {
        if (current === rawDraftAtSend) return '';
        if (current.startsWith(rawDraftAtSend)) {
          return current.slice(rawDraftAtSend.length).replace(/^\s+/, '');
        }
        return current;
      });
      setSendError('');
    } catch (err) {
      const info = logFirestoreError(err, OperationType.CREATE, path);
      const detail = info.error || '';
      setSendError(
        isJa
          ? `メッセージの送信に失敗しました。入力内容は保持されています。${detail ? `（${detail.slice(0, 120)}）` : ''}`
          : `Failed to send message. Your text was preserved.${detail ? ` (${detail.slice(0, 120)})` : ''}`
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessageNow();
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
    <div className="relative h-full w-full flex bg-slate-950/80 text-white select-none overflow-hidden">
      {/* Mobile backdrop for slide-over channel drawer */}
      {isMobileUI && mobileChannelsOpen && (
        <div
          className="absolute inset-0 z-30 bg-black/60 backdrop-blur-sm"
          onClick={() => setMobileChannelsOpen(false)}
        />
      )}

      {/* Discord-inspired Left Channel Sidebar (Slide-over drawer on Mobile UI) */}
      <div
        className={`${
          isMobileUI
            ? `absolute inset-y-0 left-0 z-40 w-[min(260px,82vw)] transition-transform duration-200 ${
                mobileChannelsOpen ? 'translate-x-0' : '-translate-x-full'
              }`
            : 'w-60 shrink-0'
        } bg-slate-950/95 backdrop-blur-2xl border-r border-white/10 flex flex-col justify-between`}
      >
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
                      setMobileChannelsOpen(false);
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
                      setMobileChannelsOpen(false);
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
        <div className="p-3 border-t border-white/10 bg-black/30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-500 flex items-center justify-center font-bold text-xs shadow shrink-0">
              {user?.name?.[0] || authEmail?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">
                {user?.name || authEmail.split('@')[0] || (isJa ? 'ローカルゲスト' : 'Local Guest')}
              </div>
              <div className={`text-[10px] font-mono truncate ${authUid ? 'text-emerald-400' : 'text-amber-300'}`}>
                {authUid
                  ? isJa
                    ? 'クラウド認証済み'
                    : 'Cloud Signed In'
                  : isJa
                    ? '未ログイン（チャット利用不可）'
                    : 'Signed Out (Chat Locked)'}
              </div>
            </div>
          </div>
          {authUid && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={isJa ? 'ログアウト' : 'Sign Out'}
              className="p-1.5 rounded-lg text-white/55 hover:text-rose-300 hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              <Icon name="LogOut" size={14} fluent={false} />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 bg-slate-900/40">
        {!authUid ? (
          <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center p-6 sm:p-8">
            <div className="w-full max-w-md rounded-3xl bg-slate-950/75 border border-white/15 backdrop-blur-2xl p-6 sm:p-7 shadow-2xl space-y-5">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
                  <Icon name="MessageSquare" size={22} fluent={false} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-white">
                    {isJa ? 'Glassium Chat にログイン' : 'Sign in to Glassium Chat'}
                  </h2>
                  <p className="text-xs text-white/60">
                    {isJa
                      ? 'ログイン完了後、このウィンドウのまま即座にチャットへ戻ります'
                      : 'Sign in right here to return immediately to your channels'}
                  </p>
                </div>
              </div>

              {/* Explicit Notice: Local profile cannot use Chat (no wizard infinite loop) */}
              <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 text-[11px] text-amber-200/90 leading-relaxed flex items-start gap-2.5">
                <Icon name="AlertTriangle" size={14} fluent={false} className="text-amber-300 shrink-0 mt-0.5" />
                <span>
                  {isJa
                    ? 'ローカルプロフィール（オフライン作成）のままではクラウドチャット・通話機能は利用できません。Google アカウント等でログインしてください。'
                    : 'Local-only profiles cannot access real-time cloud chat or voice rooms. Please sign in with Google or an email account below.'}
                </span>
              </div>

              {loginNotice && (
                <div className="rounded-2xl bg-cyan-500/15 border border-cyan-400/30 px-3.5 py-2.5 text-xs text-cyan-200 flex items-center gap-2">
                  <Icon name="Loader2" size={14} fluent={false} className="animate-spin shrink-0" />
                  <span>{loginNotice}</span>
                </div>
              )}

              {loginError && (
                <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-3 text-xs text-rose-200 space-y-1.5 select-text">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold flex items-center gap-1.5 text-rose-300">
                      <Icon name="AlertCircle" size={14} fluent={false} />
                      {isJa ? '認証エラー' : 'Authentication Error'}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/40 text-rose-200/80">
                      {loginError.code}
                    </span>
                  </div>
                  <p className="leading-relaxed">{loginError.message}</p>
                </div>
              )}

              {/* Primary Google Login */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => void handleGoogleLogin(false)}
                  disabled={loginLoading}
                  className="w-full py-3 px-4 rounded-2xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-black text-xs shadow-lg transition flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <Icon name="Globe" size={16} fluent={false} />
                  <span>
                    {loginLoading
                      ? isJa
                        ? 'Google でログイン中...'
                        : 'Signing in with Google...'
                      : isJa
                        ? 'Google アカウントでログイン'
                        : 'Sign in with Google'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleGoogleLogin(true)}
                  disabled={loginLoading}
                  className="w-full py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] text-white/75 hover:text-white transition cursor-pointer disabled:opacity-40"
                >
                  {isJa
                    ? 'ポップアップが開かない場合はリダイレクト方式でログイン'
                    : 'Popup blocked? Sign in via Redirect instead'}
                </button>
              </div>

              {/* Optional Email Sign-In / Sign-Up */}
              <div className="pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setShowEmailForm((prev) => !prev);
                    setLoginError(null);
                  }}
                  className="w-full flex items-center justify-between text-xs text-white/65 hover:text-white transition cursor-pointer py-1"
                >
                  <span>{isJa ? 'メールアドレスでログイン / 新規登録' : 'Sign in or Sign up with Email'}</span>
                  <Icon name={showEmailForm ? 'ChevronUp' : 'ChevronDown'} size={14} fluent={false} />
                </button>

                {showEmailForm && (
                  <form onSubmit={handleEmailLogin} className="mt-3 space-y-3">
                    <div className="flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setEmailMode('signin')}
                        className={`flex-1 py-1.5 rounded-xl border transition cursor-pointer ${
                          emailMode === 'signin'
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 font-bold'
                            : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white'
                        }`}
                      >
                        {isJa ? 'ログイン' : 'Sign In'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmailMode('signup')}
                        className={`flex-1 py-1.5 rounded-xl border transition cursor-pointer ${
                          emailMode === 'signup'
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 font-bold'
                            : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white'
                        }`}
                      >
                        {isJa ? '新規作成' : 'Create Account'}
                      </button>
                    </div>
                    <input
                      type="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      className="w-full rounded-xl bg-white/[0.07] border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-cyan-400"
                    />
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder={isJa ? 'パスワード（6文字以上）' : 'Password (6+ chars)'}
                      autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
                      className="w-full rounded-xl bg-white/[0.07] border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      disabled={loginLoading}
                      className="w-full py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs transition cursor-pointer disabled:opacity-40"
                    >
                      {emailMode === 'signup'
                        ? isJa
                          ? 'メールで新規登録して参加'
                          : 'Create Account & Enter Chat'
                        : isJa
                          ? 'メールでログイン'
                          : 'Sign In with Email'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        ) : isTextChannel ? (
          <>
            <div className="h-14 px-3 sm:px-6 flex items-center justify-between border-b border-white/10 bg-black/20 backdrop-blur-xl shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm min-w-0">
                {isMobileUI && (
                  <button
                    type="button"
                    onClick={() => setMobileChannelsOpen(true)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0 cursor-pointer"
                    aria-label={isJa ? 'チャンネル一覧' : 'Channels'}
                  >
                    <Icon name="Menu" size={18} />
                  </button>
                )}
                <Icon name="Hash" size={18} className="text-cyan-400 shrink-0" />
                <span className="truncate">{activeChannel}</span>
                {!isMobileUI && (
                  <span className="text-xs text-white/40 font-normal truncate">
                    | {isJa ? '最新50件リアルタイム同期' : 'Latest 50 Real-Time Sync'}
                  </span>
                )}
              </div>
              {chatError && <span className="text-[11px] text-amber-300 truncate ml-2">{chatError}</span>}
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {hasMoreOlder && (
                <div className="flex justify-center pb-2">
                  <button
                    type="button"
                    onClick={() => void handleLoadOlderMessages()}
                    disabled={loadingOlder}
                    className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] text-cyan-200 font-semibold transition cursor-pointer disabled:opacity-40"
                  >
                    {loadingOlder
                      ? isJa
                        ? '過去のメッセージを読み込み中...'
                        : 'Loading older messages...'
                      : isJa
                        ? '過去のメッセージをさらに読み込む'
                        : 'Load older messages'}
                  </button>
                </div>
              )}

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
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold text-white">{m.user}</span>
                        <span className="text-[10px] text-white/40 font-mono">
                          {new Date(m.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className="text-xs text-white/90 bg-white/[0.04] p-3 rounded-2xl border border-white/10 leading-relaxed max-w-xl select-text break-words">
                        {renderMessageContent(m.text)}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSendMessage} className="p-4 border-t border-white/10 bg-black/30 shrink-0 space-y-2.5">
              {sendError && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-[11px] text-rose-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon name="AlertCircle" size={14} fluent={false} className="text-rose-300 shrink-0" />
                    <span className="truncate">{sendError}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void sendMessageNow()}
                      disabled={isSending || !inputText.trim()}
                      className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold transition cursor-pointer disabled:opacity-40"
                    >
                      {isJa ? '再送信' : 'Retry'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSendError('')}
                      className="p-1 rounded-lg text-rose-200/70 hover:text-white cursor-pointer"
                      aria-label={isJa ? '閉じる' : 'Dismiss'}
                    >
                      <Icon name="X" size={12} fluent={false} />
                    </button>
                  </div>
                </div>
              )}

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
                  disabled={!inputText.trim() || isSending}
                  className="p-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-30 text-slate-950 transition flex items-center justify-center cursor-pointer"
                >
                  <Icon name={isSending ? 'Loader2' : 'Send'} size={15} fluent={false} className={isSending ? 'animate-spin' : ''} />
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
