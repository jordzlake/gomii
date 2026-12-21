import Link from "next/link";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import Ticker from "./Ticker";
import { getAvatar } from "@/data/emoji";
import type { SessionUser } from "@/lib/auth";

/** Player in the top left, page title in the top right. */
export default function TopBar({ user, title }: { user: SessionUser; title: string }) {
  const avatar = getAvatar(user.avatarId);
  return (
    <header className="topbar">
      <Link href="/character" className="me" aria-label="Your character">
        <span className="me-avatar">
          <Diamond size={76} variant="tint" tint={avatar.tint}>
            <Emoji code={avatar.code} size={38} animated label={avatar.name} />
          </Diamond>
          <span className="me-level">
            <b>{user.level}</b>LV
          </span>
        </span>
        <span className="me-name">
          {user.username}
          <small>{avatar.name}</small>
        </span>
      </Link>
      <div className="topbar-right">
        <h1 className="page-title">{title}</h1>
        <div className="wallet">
          <span title="Streak">
            <Icon name="fire" size={16} /> <b className="num"><Ticker value={user.streak} /></b>
          </span>
          <span title="Coins">
            <Icon name="coin" size={16} /> <b className="num"><Ticker value={user.coins} /></b>
          </span>
        </div>
      </div>
    </header>
  );
}
