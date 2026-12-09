import { withBase } from "@/lib/base-path";

type Props = {
  /** True while the game loads. When it turns false the splash fades out instead of vanishing. */
  show: boolean;
  /** The "loading" words of the game, in its language. Only read while the splash is up. */
  label?: string;
  className?: string;
};

/**
 * The GNAF (Games Nobody Asked For) splash the game boots behind. It has no hooks and no state,
 * so it is part of the page rendered at build time and the logo is up before any JavaScript runs. Hiding is only CSS
 * (.gnaf-splash in globals.css): it stays in the page, invisible and out of the way, once the game is ready.
 */
export default function GnafSplash({ show, label, className = "" }: Props) {
  return (
    <div className={`gnaf-splash ${className}`.trim()} data-hidden={show ? undefined : ""} aria-hidden={show ? undefined : true}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={withBase("/gnaf-logo.svg")} alt="GNAF, Games Nobody Asked For" width={1198} height={603} decoding="async" />
      {show && label && (
        <p role="status" className="text-sm">
          {label}
        </p>
      )}
    </div>
  );
}
