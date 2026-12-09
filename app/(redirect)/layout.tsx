import "../globals.css";
import { fontVariables } from "@/lib/fonts";

export default function RedirectLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
