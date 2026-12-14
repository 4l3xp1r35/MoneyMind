/**
 * Re-mounts on every navigation, so each screen fades in as it arrives (160ms, opacity only:
 * nothing slides, so moving between modules never feels slower). Reduced motion: no fade.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="mm-page">{children}</div>;
}
