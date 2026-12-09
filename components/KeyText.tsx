/** The glyphs the strings use for the three buttons, and the pack's key sprite drawn in their place. */
const KEYS: Record<string, string> = { "←": "rg-key-left", "→": "rg-key-right", "●": "rg-key-down" };

/**
 * A line of text with ←, → and ● (the three buttons) drawn as the pack's keyboard keys: the pixel font has no arrows.
 * The glyph stays in the text for screen readers and copy-paste.
 */
export default function KeyText({ text }: { text: string }) {
  return (
    <>
      {text.split(/([←→●])/).map((part, i) =>
        KEYS[part] ? (
          <span key={i} className={`rg-key ${KEYS[part]} mx-[calc(var(--ix)*1)] -mt-[calc(var(--ix)*2)]`}>
            <span className="sr-only">{part}</span>
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}
