"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "./Avatar";
import Emoji from "./Emoji";
import Icon from "./Icons";
import type { FriendSummary } from "@/lib/friends";

type SearchHit = { id: string; username: string; avatarId: string; level: number; state: string };

export default function FriendsBoard({
  friends,
  incoming,
  outgoing,
  tracking,
}: {
  friends: FriendSummary[];
  incoming: { id: string; person: FriendSummary }[];
  outgoing: { id: string; person: FriendSummary }[];
  tracking: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [track, setTrack] = useState(tracking);

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    const id = setTimeout(async () => {
      const res = await fetch(`/api/friends/search?q=${encodeURIComponent(query.trim())}`);
      if (res.ok) setHits((await res.json()).results);
    }, 250);
    return () => clearTimeout(id);
  }, [query]);

  async function add(username: string) {
    const res = await fetch("/api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    });
    const data = await res.json().catch(() => ({}));
    setNote(res.ok ? (data.accepted ? `You and ${username} are friends.` : `Request sent to ${username}.`) : data.error);
    setQuery("");
    setHits([]);
    router.refresh();
  }

  async function respond(id: string, accept: boolean) {
    await fetch(accept ? "/api/friends" : `/api/friends?id=${id}`, {
      method: accept ? "PATCH" : "DELETE",
      headers: { "Content-Type": "application/json" },
      body: accept ? JSON.stringify({ id }) : undefined,
    });
    router.refresh();
  }

  async function removeFriend(friendId: string) {
    await fetch(`/api/friends?friendId=${friendId}`, { method: "DELETE" });
    router.refresh();
  }

  async function toggleTracking() {
    const next = !track;
    setTrack(next);
    await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackFriends: next }),
    });
    router.refresh();
  }

  return (
    <>
      <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
        <div>
          <b>Track friends</b>
          <div className="muted" style={{ fontSize: 14 }}>
            Counts new achievements on the Friends tab. Repeating chores never appear.
          </div>
        </div>
        <button
          className={`switch ${track ? "switch--on" : ""}`}
          role="switch"
          aria-checked={track}
          aria-label="Track friends"
          onClick={toggleTracking}
        >
          <span />
        </button>
      </div>

      {note && <div className="note note--info anim-pop" style={{ margin: "12px 0" }}>{note}</div>}

      <div className="field" style={{ marginTop: 14 }}>
        <label htmlFor="find">Find someone by name</label>
        <span className="search">
          <Icon name="search" />
          <input
            id="find"
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Their name in gomii"
          />
        </span>
      </div>

      {hits.length > 0 && (
        <div className="stack stagger" style={{ marginBottom: 16 }}>
          {hits.map((h) => (
            <div className="friend-row" key={h.id}>
              <Avatar id={h.avatarId} size={56} />
              <div>
                <b>{h.username}</b>
                <small className="muted" style={{ display: "block" }}>Level {h.level}</small>
              </div>
              {h.state === "accepted" ? (
                <span className="label">Friends</span>
              ) : h.state === "pending" ? (
                <span className="label">Waiting</span>
              ) : (
                <button className="btn btn--easy btn--sm" onClick={() => add(h.username)}>Add</button>
              )}
            </div>
          ))}
        </div>
      )}

      {incoming.length > 0 && (
        <>
          <div className="section-head">
            <h2>Wants to be friends</h2>
            <span>{incoming.length}</span>
          </div>
          <div className="stack stagger">
            {incoming.map((r) => (
              <div className="friend-row" key={r.id}>
                <Avatar id={r.person.avatarId} size={56} />
                <div>
                  <b>{r.person.username}</b>
                  <small className="muted" style={{ display: "block" }}>Level {r.person.level}</small>
                </div>
                <div className="row">
                  <button className="btn btn--good btn--sm" onClick={() => respond(r.id, true)}>Accept</button>
                  <button className="btn btn--quiet btn--sm" onClick={() => respond(r.id, false)}>Decline</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-head">
        <h2>Your friends</h2>
        <span>{friends.length}</span>
      </div>

      {friends.length === 0 ? (
        <div className="empty">
          <Emoji name="wave" size={52} animated />
          <p>No friends yet. Search a name above to send the first request.</p>
        </div>
      ) : (
        <div className="stack stagger">
          {friends.map((f) => (
            <div className="friend-row" key={f.id}>
              <Link href={`/friends/${f.id}`} aria-label={f.username}>
                <Avatar id={f.avatarId} size={56} />
              </Link>
              <Link href={`/friends/${f.id}`} style={{ color: "inherit" }}>
                <b>{f.username}</b>
                <small className="muted" style={{ display: "block" }}>
                  Level {f.level} · {f.streak} day streak · {f.cheersReceived} good jobs
                </small>
              </Link>
              <button className="btn btn--quiet btn--sm" onClick={() => { if (window.confirm(`Remove ${f.username} from friends?`)) removeFriend(f.id); }}>Remove</button>
            </div>
          ))}
        </div>
      )}

      {outgoing.length > 0 && (
        <>
          <div className="section-head">
            <h2>Waiting on them</h2>
            <span>{outgoing.length}</span>
          </div>
          <div className="chip-row">
            {outgoing.map((r) => (
              <span className="chip" key={r.id}>
                {r.person.username}
                <button aria-label={`Cancel request to ${r.person.username}`} onClick={() => respond(r.id, false)} style={{ display: "inline-grid" }}>
                  <Icon name="close" size={12} />
                </button>
              </span>
            ))}
          </div>
        </>
      )}
    </>
  );
}
