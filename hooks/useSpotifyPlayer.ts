"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { QueueItem } from "@/types/queue";
import { orderUpcoming } from "@/lib/order";

export interface SpotifyPlayerState {
  deviceReady: boolean;
  isPlaying: boolean;
  currentTrack: Spotify.Track | null;
  volume: number;
  position: number;
  duration: number;
}

export interface SpotifyPlayerControls {
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => Promise<void>;
  previous: () => Promise<void>;
  skip: () => Promise<void>;
  setVolume: (value: number) => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
}

export function useSpotifyPlayer(queue: QueueItem[]): SpotifyPlayerState & SpotifyPlayerControls {
  const { data: session } = useSession();

  const [deviceReady, setDeviceReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTrack, setCurrentTrack] = useState<Spotify.Track | null>(null);
  const [volume, setVolumeState] = useState(() => {
    if (typeof window === "undefined") return 0.5;
    return parseFloat(localStorage.getItem("tagtunes_volume") ?? "0.5");
  });
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  const playerRef = useRef<Spotify.Player | null>(null);
  const playerInitialised = useRef(false);
  const queueRef = useRef<QueueItem[]>([]);
  const deviceIdRef = useRef<string | null>(null);
  const accessTokenRef = useRef<string | null>(null);
  const currentTrackRef = useRef<Spotify.Track | null>(null);
  const positionRef = useRef(0);
  const isPlayingRef = useRef(false);
  const fallbackRef = useRef<{ id: string; uris: string[] } | null>(null);
  const recentFallbackRef = useRef<string[]>([]);

  useEffect(() => { queueRef.current = queue; }, [queue]);

  useEffect(() => {
    if (session?.accessToken) accessTokenRef.current = session.accessToken;
  }, [session?.accessToken]);

  useEffect(() => {
    if (!session?.accessToken) return;
    if (playerInitialised.current) return;
    playerInitialised.current = true;

    const initPlayer = () => {
      const p = new window.Spotify.Player({
        name: "TagTunes Player",
        getOAuthToken: (cb) => cb(accessTokenRef.current!),
        volume: 0.5,
      });

      p.addListener("ready", ({ device_id }) => {
        deviceIdRef.current = device_id;
        setDeviceReady(true);
        p.setVolume(parseFloat(localStorage.getItem("tagtunes_volume") ?? "0.5"));
      });

      p.addListener("player_state_changed", (state) => {
        if (!state) return;

        // Keep ref in sync with state
        currentTrackRef.current = state.track_window.current_track;
        setCurrentTrack(state.track_window.current_track);
        setIsPlaying(!state.paused);
        setPosition(state.position);
        setDuration(state.duration);

        if (state.paused && state.position === 0 && !state.track_window.next_tracks.length) {
          playNextTrack();
        }
      });

      p.connect();
      playerRef.current = p;
    };

    if (window.Spotify) {
      initPlayer();
    } else {
      window.onSpotifyWebPlaybackSDKReady = initPlayer;
    }

    return () => {
      playerRef.current?.disconnect();
    };
  }, [session?.accessToken]);

  // Song seek
  useEffect(() => { positionRef.current = position; }, [position]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => {
    const interval = setInterval(() => {
      if (isPlayingRef.current) {
        setPosition((p) => Math.min(p + 1000, duration));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [duration]);

  function getRoomCode() {
    return decodeURIComponent(window.location.pathname.split("/").pop() ?? "").toUpperCase();
  }

  // Loads the room's fill playlist (cached) and returns a random track we haven't just played.
  async function pickFallbackUri(roomCode: string): Promise<string | null> {
    const roomRes = await fetch(`/api/rooms?code=${roomCode}`);
    const room = await roomRes.json();
    const playlistId: string | null = room?.fallback_playlist_id ?? null;
    if (!playlistId || !accessTokenRef.current) return null;

    if (fallbackRef.current?.id !== playlistId) {
      const uris: string[] = [];
      let url: string | null =
        `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=100&fields=next,items(is_local,track(uri,type))`;
      for (let page = 0; url && page < 5; page++) {
        const res: Response = await fetch(url, {
          headers: { Authorization: `Bearer ${accessTokenRef.current}` },
        });
        if (!res.ok) break;
        const data = await res.json();
        for (const it of data.items ?? []) {
          if (!it.is_local && it.track?.type === "track" && it.track.uri) uris.push(it.track.uri);
        }
        url = data.next;
      }
      fallbackRef.current = { id: playlistId, uris };
    }

    const { uris } = fallbackRef.current;
    if (uris.length === 0) return null;

    // Avoid repeating the last ~10 songs (or half the playlist if it's small).
    const avoid = new Set(recentFallbackRef.current);
    const fresh = uris.filter((u) => !avoid.has(u));
    const pool = fresh.length > 0 ? fresh : uris;
    const choice = pool[Math.floor(Math.random() * pool.length)];
    recentFallbackRef.current = [...recentFallbackRef.current, choice].slice(-Math.min(10, Math.floor(uris.length / 2)));
    return choice;
  }

  async function playNextTrack() {
    const roomCode = getRoomCode();
    const res = await fetch(`/api/queue?room_id=${roomCode}`);
    const fullQueue: QueueItem[] = await res.json();
    const next = orderUpcoming(fullQueue)[0];
    if (!deviceIdRef.current || !accessTokenRef.current) return;

    if (!next) {
      // Queue is empty: fill the gap from the host's playlist, if one is set.
      const uri = await pickFallbackUri(roomCode);
      if (!uri) return;
      await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceIdRef.current}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${accessTokenRef.current}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ uris: [uri] }),
      });
      return;
    }

    await fetch("/api/queue", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: next.id, new_played: true }),
    });

    await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceIdRef.current}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessTokenRef.current}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ uris: [next.track_uri] }),
    });
  }

  async function play() {
    if (currentTrackRef.current) {
      // Resume the paused track instead of jumping to the next one
      playerRef.current?.resume();
    } else {
      await playNextTrack();
    }
  }

  function pause() {
    playerRef.current?.pause();
  }

  async function togglePlay() {
    if (isPlaying) {
      pause();
    } else {
      await play();
    }
  }

  async function previous() {
    if (!deviceIdRef.current || !accessTokenRef.current) return;

    const roomCode = getRoomCode();
    const res = await fetch(`/api/queue?room_id=${roomCode}`);
    const fullQueue: QueueItem[] = await res.json();

    const orderedPlayed = fullQueue
      .filter((item) => item.played);
    const curr = orderedPlayed[orderedPlayed.length - 1];
    const prev = orderedPlayed[orderedPlayed.length - 2];

    if (!prev) return;

    await fetch("/api/queue", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: prev.id, new_played: false }),
    });

    if (curr) {
      await fetch("/api/queue", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: curr.id, new_played: false }),
      });
    }

    await playNextTrack();
  }

  async function skip() {
    await playerRef.current?.nextTrack();
    await playNextTrack();
  }

  async function setVolume(value: number) {
    const clamped = Math.max(0, Math.min(1, value));
    await playerRef.current?.setVolume(clamped);
    setVolumeState(clamped);
    localStorage.setItem("tagtunes_volume", String(clamped));
  }

  async function seek(positionMs: number) {
    await playerRef.current?.seek(positionMs);
  }

  return {
    deviceReady, isPlaying, currentTrack, volume, position, duration,
    play, pause, togglePlay, previous, skip, setVolume, seek};
}