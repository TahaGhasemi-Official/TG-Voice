import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Activity, AudioLines, Check, ChevronRight, CircleHelp, Copy, Headphones, LogOut, Mic, MicOff, Monitor, Plus, Radio, Search, Settings2, ShieldCheck, Signal, Users, X } from "lucide-react";
import { detectPlatform, makePublicId } from "./lib/identity";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

type Room = { id: string; name: string; code: string; passwordRequired: boolean; owner: string; members: string[]; created: number };
type RoomRow = { id: string; room_code: string; name: string; owner_name: string; members: string[] | null; member_count?: number; password_required: boolean; created_at: string };
const fromRoomRow = (row: RoomRow): Room => ({ id: row.id, name: row.name, code: String(row.room_code).trim(), passwordRequired: Boolean(row.password_required), owner: row.owner_name || "TG Voice user", members: row.members || [], created: new Date(row.created_at).getTime() });

export default function App() {
  const platform = useMemo(() => detectPlatform(), []);
  const [name, setName] = useState(localStorage.getItem("tg_name") || "");
  const [publicId, setPublicId] = useState(localStorage.getItem("tg_id") || "");
  const [ready, setReady] = useState(Boolean(localStorage.getItem("tg_name") && localStorage.getItem("tg_id")));
  const [rooms, setRooms] = useState<Room[]>(() => { try { return JSON.parse(localStorage.getItem("tg_rooms") || "[]") as Room[]; } catch { return []; } });
  const [active, setActive] = useState<Room | null>(null);
  const [muted, setMuted] = useState(false);
  const [micReady, setMicReady] = useState(false);
  const [micError, setMicError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showConnect, setShowConnect] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [roomPassword, setRoomPassword] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const notify = (message: string) => setToast(message);

  const ensureSession = useCallback(async () => {
    if (!supabase) return null;
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session?.user) return sessionData.session.user.id;
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw new Error(`Supabase anonymous sign-in failed: ${error.message}. Enable Anonymous Sign-Ins in Supabase Authentication settings.`);
    if (!data.user) throw new Error("Supabase did not return an authenticated user.");
    return data.user.id;
  }, []);

  const registerProfile = useCallback(async (displayName: string, id: string) => {
    if (!supabase) return;
    const { error } = await supabase.rpc("tg_register_profile", { p_public_id: id, p_display_name: displayName, p_platform: platform.os, p_architecture: platform.architecture });
    if (error) throw error;
  }, [platform]);

  const refreshRooms = useCallback(async () => {
    if (!supabase || !isSupabaseConfigured) return;
    const { data, error } = await supabase.rpc("tg_list_rooms");
    if (error) throw error;
    const nextRooms = ((data || []) as RoomRow[]).map(fromRoomRow);
    setRooms(nextRooms);
    localStorage.setItem("tg_rooms", JSON.stringify(nextRooms));
    setActive(current => current ? nextRooms.find(room => room.id === current.id) || current : null);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !ready) return;
    let mounted = true;
    const initialize = async () => {
      try { await ensureSession(); await registerProfile(name, publicId); if (mounted) await refreshRooms(); }
      catch (error) { if (mounted) notify(error instanceof Error ? error.message : "Could not connect to Supabase."); }
    };
    void initialize();
    const timer = window.setInterval(() => { void refreshRooms().catch(() => undefined); }, 5000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [ready, name, publicId, ensureSession, registerProfile, refreshRooms]);

  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(""), 3500); return () => window.clearTimeout(timer); }, [toast]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    let audioContext: AudioContext | null = null;
    let animationFrame = 0;
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone access is not available in this browser. Use an up-to-date browser over HTTPS.");
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
        if (!alive) { stream.getTracks().forEach(track => track.stop()); return; }
        streamRef.current = stream;
        stream.getAudioTracks().forEach(track => { track.enabled = !muted; });
        setMicReady(true); setMicError("");
        audioContext = new AudioContext();
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser(); analyser.fftSize = 256; source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => { analyser.getByteFrequencyData(data); const average = data.reduce((sum, value) => sum + value, 0) / data.length; setSpeaking(average > 20 && !muted); animationFrame = requestAnimationFrame(tick); };
        tick();
      } catch (error) { setMicError(error instanceof Error ? error.message : "Microphone permission denied."); setMicReady(false); }
    };
    void start();
    return () => { alive = false; cancelAnimationFrame(animationFrame); void audioContext?.close(); streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; setMicReady(false); setSpeaking(false); };
  }, [active?.id]);

  useEffect(() => { streamRef.current?.getAudioTracks().forEach(track => { track.enabled = !muted; }); if (muted) setSpeaking(false); }, [muted]);

  const enter = async () => {
    const displayName = name.trim(); if (!displayName) return; setBusy(true);
    try {
      const id = publicId || makePublicId();
      if (isSupabaseConfigured) { await ensureSession(); await registerProfile(displayName, id); }
      setPublicId(id); setName(displayName); localStorage.setItem("tg_name", displayName); localStorage.setItem("tg_id", id); setReady(true); notify("Welcome to TG Voice.");
    } catch (error) { notify(error instanceof Error ? error.message : "Could not sign in."); }
    finally { setBusy(false); }
  };

  const createRoom = async () => {
    if (!roomName.trim()) return; setBusy(true);
    try {
      let room: Room;
      if (supabase && isSupabaseConfigured) {
        await ensureSession();
        const { data, error } = await supabase.rpc("tg_create_room", { p_name: roomName.trim(), p_password: roomPassword });
        if (error) throw error;
        const row = (Array.isArray(data) ? data[0] : data) as RoomRow | null;
        if (!row) throw new Error("The room was not returned by Supabase.");
        room = fromRoomRow(row); await refreshRooms();
      } else {
        room = { id: crypto.randomUUID(), name: roomName.trim(), code: makePublicId(), passwordRequired: Boolean(roomPassword), owner: name, members: [name], created: Date.now() };
        setRooms(current => [room, ...current]);
      }
      setActive(room); setShowCreate(false); setRoomName(""); setRoomPassword("");
      notify(isSupabaseConfigured ? "Room created and shared with everyone." : "Local preview room created. Configure Supabase to share rooms between devices.");
    } catch (error) { notify(error instanceof Error ? error.message : "Could not create room."); }
    finally { setBusy(false); }
  };

  const connectRoom = async () => {
    setBusy(true);
    try {
      let room: Room | undefined;
      if (supabase && isSupabaseConfigured) {
        await ensureSession();
        const { data, error } = await supabase.rpc("tg_join_room", { p_room_code: roomCode.trim(), p_password: joinPassword });
        if (error) throw error;
        const row = (Array.isArray(data) ? data[0] : data) as RoomRow | null;
        if (!row) throw new Error("Room not found or the password is incorrect.");
        room = fromRoomRow(row); await refreshRooms();
      } else {
        const localRooms = rooms.length ? rooms : JSON.parse(localStorage.getItem("tg_rooms") || "[]") as Room[];
        room = localRooms.find(item => item.code === roomCode.trim());
        if (!room) throw new Error("Room ID not found in this browser. Configure Supabase for cross-device rooms.");
        if (room.passwordRequired && !joinPassword) throw new Error("This room requires a password.");
        room = { ...room, members: Array.from(new Set([...room.members, name])) };
        setRooms(current => current.map(item => item.id === room!.id ? room! : item));
      }
      if (!room) throw new Error("Could not load the joined room.");
      setActive(room); setShowConnect(false); setRoomCode(""); setJoinPassword(""); notify("Connected to room.");
    } catch (error) { notify(error instanceof Error ? error.message : "Could not join room."); }
    finally { setBusy(false); }
  };

  const leave = async () => {
    const current = active; setActive(null); if (!current) return;
    if (supabase && isSupabaseConfigured) {
      const { error } = await supabase.rpc("tg_leave_room", { p_room_id: current.id });
      if (error) notify(error.message);
      await refreshRooms().catch(error => notify(error instanceof Error ? error.message : "Could not refresh rooms."));
    } else {
      const next = rooms.map(room => room.id === current.id ? { ...room, members: room.members.filter(member => member !== name || member === room.owner) } : room);
      setRooms(next); localStorage.setItem("tg_rooms", JSON.stringify(next));
    }
  };

  const copy = async (value: string) => { try { await navigator.clipboard.writeText(value); notify("Copied to clipboard."); } catch { notify(`Room ID: ${value}`); } };
  const filtered = rooms.filter(room => `${room.name} ${room.code}`.toLowerCase().includes(search.toLowerCase()));
  const browserReady = platform.hasMicrophoneApi && platform.secureContext;

  if (!ready) return <main className="login-shell"><div className="login-glow"/><section className="login-card">
    <div className="brand"><div className="brand-icon"><AudioLines/></div><span>TG<span className="blue">VOICE</span></span></div><div className="eyebrow">YOUR SPACE. YOUR VOICE.</div><h1>Sound better.<br/><span>Connect closer.</span></h1><p className="muted">Create private voice rooms and bring your squad together.</p>
    <label>Display name</label><input value={name} onChange={event => setName(event.target.value)} placeholder="How should we call you?" maxLength={24}/><div className="id-preview"><span>PUBLIC USER ID</span><strong>{publicId || "Generated automatically"}</strong><ShieldCheck size={16}/></div>
    <button className="primary full" onClick={enter} disabled={!name.trim() || busy}>{busy ? "Connecting…" : "Enter TG Voice"} <ChevronRight size={18}/></button><p className="fine">By continuing, you agree to use TG Voice respectfully.</p>
  </section><footer>Powered by <a href="https://tahaghasemi-official.github.io/about" target="_blank" rel="noreferrer">TahaGhasemi</a></footer></main>;

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><div className="brand-icon"><AudioLines/></div><span>TG<span className="blue">VOICE</span></span></div><div className="side-label">WORKSPACE</div>
      <button className={`nav-item ${!active ? "selected" : ""}`} onClick={() => setActive(null)}><Activity size={18}/> Dashboard</button><button className="nav-item" onClick={() => setShowCreate(true)}><Plus size={18}/> Create room</button>
      <div className="side-bottom"><div className="user-mini"><div className="avatar">{name.slice(0, 1).toUpperCase()}</div><div><b>{name}</b><small>ID: {publicId}</small></div><button className="icon-button" title="Sign out" onClick={async () => { await leave(); if (supabase) await supabase.auth.signOut(); setReady(false); localStorage.removeItem("tg_name"); localStorage.removeItem("tg_id"); }}><LogOut size={16}/></button></div><div className="version">TG VOICE <span>v1.0.0</span></div></div>
    </aside>
    <main className="main"><header className="topbar"><div><div className="breadcrumb">WORKSPACE <span>/</span> {active ? active.name.toUpperCase() : "OVERVIEW"}</div><h2>{active ? "Voice room" : `Welcome back, ${name}`}</h2></div><div className="top-actions"><div className="connection-pill"><span className="pulse-dot"/> {isSupabaseConfigured ? "SUPABASE CONNECTED" : "LOCAL PREVIEW"}</div><button className="icon-button" title="Settings"><Settings2 size={19}/></button><div className="avatar small">{name.slice(0, 1).toUpperCase()}</div></div></header>
    {active ? <section className="room-view"><div className="room-heading"><div><div className="eyebrow">LIVE VOICE CHANNEL</div><h1>{active.name}</h1><p className="muted">Room ID <b>{active.code}</b> <button className="text-icon" onClick={() => void copy(active.code)}><Copy size={14}/></button></p></div><button className="secondary" onClick={() => void leave()}><LogOut size={16}/> Leave room</button></div>
      <div className="room-stage"><div className="stage-top"><span><span className="live-dot"/> LIVE SESSION</span><span><Users size={15}/> {active.members.length} members</span></div><div className="participant-grid">{active.members.map((member, index) => <motion.div layout key={`${member}-${index}`} className={`participant ${member === name && speaking ? "speaking" : ""}`}><div className="participant-avatar">{member.slice(0, 1).toUpperCase()}<span className="mic-state">{member === name ? (muted ? <MicOff size={13}/> : <Mic size={13}/>) : <Mic size={13}/>}</span></div><b>{member}{member === name ? " (You)" : ""}</b><small>{member === active.owner ? "HOST" : "CONNECTED"}</small></motion.div>)}</div>
        <div className="audio-status">{speaking ? <><span className="sound-bars"><i/><i/><i/><i/></span> Your microphone is picking up audio</> : micReady ? "Microphone is ready" : "Waiting for microphone permission"}{micError && <span className="error-text">{micError}</span>}</div>
        <div className="controls"><button className={`control-button ${muted ? "is-muted" : ""}`} onClick={() => setMuted(value => !value)}>{muted ? <MicOff/> : <Mic/>}<span>{muted ? "Unmute" : "Mute"}</span></button><button className="control-button" onClick={() => notify("Audio output is controlled by your system.")}><Headphones/><span>Audio</span></button><button className="control-button" onClick={() => void copy(active.code)}><Copy/><span>Invite</span></button><button className="control-button danger" onClick={() => void leave()}><LogOut/><span>Disconnect</span></button></div>
      </div><div className="notice"><CircleHelp size={17}/><span><b>Audio preview mode:</b> Microphone capture and local voice activity detection are enabled. Remote participant audio requires the WebRTC media/signaling service, which is not yet included in this release.</span></div>
    </section> : <>
      <section className="hero"><div><div className="eyebrow"><span className="live-dot"/> VOICE COMMUNICATION, REIMAGINED</div><h1>Make room for<br/><span>great conversations.</span></h1><p>Low-latency voice spaces for teams, friends, and communities.</p><div className="hero-actions"><button className="primary" onClick={() => setShowCreate(true)}><Plus size={18}/> Create a room</button><button className="secondary" onClick={() => setShowConnect(true)}><Signal size={17}/> Join with ID</button></div></div>
        <div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orb-center"><AudioLines size={48}/></div><div className="float-chip chip-a"><span className="live-dot"/> LIVE AUDIO</div><div className="float-chip chip-b"><Users size={15}/> GROUP CHAT</div><div className="waveform">{Array.from({ length: 29 }, (_, index) => <i key={index} style={{ height: `${12 + Math.abs(Math.sin(index * .65)) * 48}px` }}/>)}</div></div>
      </section>
      <section className="system-card"><div className="system-left"><div className="system-icon"><Monitor size={20}/></div><div><b>Device compatibility</b><p>{platform.os} · {platform.architecture} architecture</p></div></div><div className="health healthy"><span/>CROSS-PLATFORM</div><div className="system-note">{browserReady ? "This device and secure browser context support microphone access." : "The web app is available on this device. Microphone access requires HTTPS and a supported modern browser."}</div></section>
      <div className="section-head"><div><div className="eyebrow">GET STARTED</div><h3>Your voice hub</h3></div><span className="muted">Choose how you want to connect</span></div>
      <section className="action-grid"><motion.button whileHover={{ y: -4 }} className="action-card create" onClick={() => setShowCreate(true)}><div className="card-icon"><Plus/></div><div className="card-arrow"><ChevronRight/></div><h3>Create Room</h3><p>Start a new private voice space and invite your people.</p><span className="card-link">CREATE A ROOM <ChevronRight size={14}/></span></motion.button>
        <motion.button whileHover={{ y: -4 }} className="action-card connect" onClick={() => setShowConnect(true)}><div className="card-icon"><Radio/></div><div className="card-arrow"><ChevronRight/></div><h3>Connect to Room</h3><p>Have a room ID? Enter it and join the conversation.</p><span className="card-link">JOIN A ROOM <ChevronRight size={14}/></span></motion.button>
        <div className="action-card directory"><div className="directory-top"><div className="card-icon"><Users/></div><span className="room-count">{rooms.length} ROOMS</span></div><h3>Room Directory</h3><p>Explore available spaces and find your community.</p><button className="card-link" onClick={() => document.getElementById("directory")?.scrollIntoView({ behavior: "smooth" })}>BROWSE ROOMS <ChevronRight size={14}/></button></div>
      </section>
      <section className="directory-section" id="directory"><div className="section-head"><div><div className="eyebrow">DISCOVER</div><h3>Public room directory</h3></div><div className="searchbox"><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search rooms..."/></div></div>
        <div className="room-list">{filtered.map(room => <div className="room-row" key={room.id}><div className="room-symbol"><AudioLines/></div><div className="room-info"><b>{room.name}</b><small>Room ID: {room.code} · Hosted by {room.owner}</small></div><div className="room-members"><Users size={15}/>{room.members.length}</div><span className="room-lock">{room.passwordRequired ? "PRIVATE" : "OPEN"}</span><button className="join-small" onClick={() => { setRoomCode(room.code); setShowConnect(true); }}>Join <ChevronRight size={15}/></button></div>)}{filtered.length === 0 && <div className="empty">No active rooms found. Create the first room and it will appear here for everyone.</div>}</div>
      </section>
    </>}
    <footer className="app-footer"><span>© 2026 TG Voice. Built for better conversations.</span><span>POWERED BY <a href="https://tahaghasemi-official.github.io/about" target="_blank" rel="noreferrer">TAHAGHASEMI</a></span></footer>
    </main>
    <AnimatePresence>{(showCreate || showConnect) && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setShowCreate(false); setShowConnect(false); } }}><motion.div initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} className="modal"><button className="modal-close" onClick={() => { setShowCreate(false); setShowConnect(false); }}><X/></button><div className="eyebrow">{showCreate ? "NEW VOICE SPACE" : "JOIN A VOICE SPACE"}</div><h2>{showCreate ? "Create your room" : "Connect to a room"}</h2><p className="muted">{showCreate ? "Set up a private place for your next conversation." : "Enter the room credentials shared by the host."}</p>
      {showCreate ? <><label>Room name</label><input value={roomName} onChange={event => setRoomName(event.target.value)} placeholder="e.g. Friday Gaming Session" maxLength={40}/><label>Password <span className="optional">OPTIONAL</span></label><input value={roomPassword} onChange={event => setRoomPassword(event.target.value)} placeholder="Set a room password" type="password"/><button className="primary full" onClick={() => void createRoom()} disabled={!roomName.trim() || busy}>{busy ? "Creating…" : "Create voice room"} <ChevronRight size={17}/></button></> : <><label>Room ID</label><input value={roomCode} onChange={event => setRoomCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Enter 6-digit room ID" maxLength={6}/><label>Room password</label><input value={joinPassword} onChange={event => setJoinPassword(event.target.value)} placeholder="Enter password (leave blank if open)" type="password"/><button className="primary full" onClick={() => void connectRoom()} disabled={roomCode.length !== 6 || busy}>{busy ? "Connecting…" : "Connect to room"} <ChevronRight size={17}/></button></>}
    </motion.div></div>}</AnimatePresence>
    <AnimatePresence>{toast && <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="toast"><Check size={16}/>{toast}</motion.div>}</AnimatePresence>
  </div>;
}
