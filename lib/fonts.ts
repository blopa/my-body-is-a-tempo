import { Press_Start_2P, Roboto } from "next/font/google";

/** The long text of the Career Log (.rg-prose). */
export const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "700"],
});

/** The pixel font of every menu, drawn on an 8 px grid (see .resume-ui in app/globals.css). */
export const pressStart = Press_Start_2P({
  variable: "--font-press-start",
  subsets: ["latin", "latin-ext"],
  weight: "400",
});

export const fontVariables = `${roboto.variable} ${pressStart.variable}`;
