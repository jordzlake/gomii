"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import { AVATARS } from "@/data/emoji";
import { sfx } from "@/lib/sound";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [avatarId, setAvatarId] = useState(AVATARS[0].id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const register = mode === "register";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(register ? "/api/auth/register" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(register ? { email, password, username, avatarId } : { email, password }),
    });
    if (!res.ok) {
      setBusy(false);
      sfx("error");
      setError((await res.json().catch(() => ({}))).error ?? "Something went wrong. Try again.");
      return;
    }
    sfx("complete");
    router.push("/today");
    router.refresh();
  }

  return (
    <main className="auth">
      <div className="auth-card page">
        <div className="auth-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="gomii" />
          <p>Level up your real life, one small task at a time.</p>
        </div>

        <form className="panel panel--double" onSubmit={submit}>
          <h2 style={{ marginBottom: 18 }}>{register ? "Create your character" : "Welcome back"}</h2>

          {error && (
            <div className="note anim-shake" style={{ marginBottom: 14 }} role="alert">
              {error}
            </div>
          )}

          {register && (
            <>
              <div className="field">
                <span className="label">Pick a companion</span>
                <div className="avatar-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(62px, 1fr))", maxHeight: 220, overflowY: "auto" }}>
                  {AVATARS.map((a) => (
                    <button type="button" key={a.id} className="avatar-opt" aria-pressed={a.id === avatarId} onClick={() => setAvatarId(a.id)} title={a.blurb}>
                      <Diamond size={62} variant={a.id === avatarId ? "solid" : "tint"} tint={a.tint}>
                        <Emoji code={a.code} size={28} animated={a.id === avatarId} label={a.name} />
                      </Diamond>
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label htmlFor="name">Name</label>
                <input id="name" className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="nickname" maxLength={24} required />
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={register ? "new-password" : "current-password"}
              minLength={register ? 8 : undefined}
              required
            />
          </div>

          <button className="btn btn--block" disabled={busy}>
            {busy ? "One moment" : register ? "Start playing" : "Sign in"}
          </button>
        </form>

        <p className="auth-switch">
          {register ? (
            <>Already playing? <Link href="/login">Sign in</Link></>
          ) : (
            <>New here? <Link href="/register">Create a character</Link></>
          )}
        </p>
      </div>
    </main>
  );
}
