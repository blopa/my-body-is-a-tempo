"use client";

import { useState } from "react";
import InlineMarkdown from "@/components/InlineMarkdown";
import type { CareerEntry, CareerKind } from "@/lib/career";
import type { ResumeGameStrings } from "@/lib/content";
import { fmt } from "@/lib/format";
import { MEMORY_PRICE, shopOffers } from "@/lib/shop";
import Panel from "./Panel";

type Props = {
  t: ResumeGameStrings;
  entries: CareerEntry[];
  found: ReadonlySet<string>;
  wallet: number;
  /** Buys a locked memory of that kind: its id, or null when it could not. */
  onBuy: (category: CareerKind) => string | null;
  onLog: () => void;
  onClose: () => void;
};

/** Coins from the runs buy memories: pick a part of the career, get a locked entry of it, shown right here. */
export default function ShopScreen({ t, entries, found, wallet, onBuy, onLog, onClose }: Props) {
  const [bought, setBought] = useState<string | null>(null);
  const offers = shopOffers(entries, found, wallet);
  const label: Record<CareerKind, string> = { work: t.log_work, project: t.log_project, recognition: t.log_recognition };
  const entry = entries.find((item) => item.id === bought);
  const soldOut = offers.every((offer) => offer.left === 0);
  return (
    <Panel title={t.shop_title}>
      <p className="rg-small">{t.shop_text}</p>
      <p className="rg-accent flex items-center justify-center gap-1" aria-live="polite">
        {fmt(t.shop_wallet, { coins: wallet })} <span className="rg-coin" aria-hidden />
      </p>
      {entry ? (
        <div className="rg-dialog" role="status">
          <p className="rg-small rg-accent uppercase">{t.shop_bought}</p>
          <p className="rg-accent">{entry.title}</p>
          <p className="rg-small rg-dim-text">{[entry.org, entry.date].filter(Boolean).join(" · ")}</p>
          <p className="rg-prose mt-1">
            <InlineMarkdown>{entry.description}</InlineMarkdown>
          </p>
        </div>
      ) : null}
      {soldOut ? (
        <p className="rg-small rg-dim-text text-center">{t.log_complete}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {offers.map((offer) => (
            // The price goes under a name too long to share the line ("Reconhecimento" on a phone), instead of breaking it.
            <li key={offer.category} className="rg-well flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1">
              <div className="min-w-0">
                <p>{label[offer.category]}</p>
                <p className="rg-small rg-dim-text">{offer.left > 0 ? fmt(t.shop_left, { left: offer.left }) : t.shop_sold_out}</p>
              </div>
              <button
                type="button"
                className="rg-btn rg-small ml-auto shrink-0"
                disabled={!offer.affordable}
                aria-label={fmt(t.shop_buy, { price: offer.price })}
                onClick={() => setBought(onBuy(offer.category))}
              >
                <span className="inline-flex items-center gap-1">
                  {offer.price} <span className="rg-coin" aria-hidden />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!soldOut && wallet < MEMORY_PRICE && <p className="rg-small rg-dim-text text-center">{fmt(t.shop_need, { missing: MEMORY_PRICE - wallet })}</p>}
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="rg-link rg-small min-w-0 text-left" onClick={onLog}>
          {t.shop_log}
        </button>
        <button type="button" className="rg-btn shrink-0" onClick={onClose} autoFocus>
          {t.shop_close}
        </button>
      </div>
    </Panel>
  );
}
