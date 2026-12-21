/** Re-mounts on every navigation, so each screen slides in. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <main className="page">{children}</main>;
}
