import Diamond from "./Diamond";
import Emoji from "./Emoji";
import { getAvatar } from "@/data/emoji";

export default function Avatar({ id, size = 56, animated = false }: { id: string; size?: number; animated?: boolean }) {
  const a = getAvatar(id);
  return (
    <Diamond size={size} variant="tint" tint={a.tint} title={a.name}>
      <Emoji code={a.code} size={Math.round(size * 0.48)} animated={animated} label={a.name} />
    </Diamond>
  );
}
