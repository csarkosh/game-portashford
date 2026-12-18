import { safeHref, type CreditEntry } from "@csarkosh/engine/game/credits";
import { CREDITS } from "../game/words.js";
import { tr } from "../i18n/tr.js";
import { CREDIT_WORDS } from "./creditsWords.js";

export type EpisodeCredit = CreditEntry & { notes?: readonly string[] };

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

function reference(text: string, url: string) {
  const href = safeHref(url);
  if (href === null) return document.createTextNode(text);
  const anchor = node("a", text);
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

let uniqueId = 0;

/** Creator credit stays above the scrolling list of numbered third-party references. */
export function renderEpisodeCredits(root: HTMLElement, entries: readonly EpisodeCredit[], back: () => void, notices?: HTMLElement) {
  const creator = node("div", "", "episode-creator");
  const name = node("strong");
  name.append(reference("Cyrus Sarkosh", "https://csarko.sh/"));
  creator.append(node("p", tr(CREDIT_WORDS.creator)), name);

  const assets = node("h3", tr(CREDIT_WORDS.assets));
  assets.id = `episode-assets-${++uniqueId}`;
  const list = node("ol", "", "episode-citations");
  for (const entry of entries) {
    const item = node("li");
    const title = node("cite");
    title.append(reference(entry.source || entry.id, entry.url));
    const author = node("div", entry.author, "credit-author");
    const license = node("div", "", "credit-license");
    license.append(reference(entry.license, entry.licenseUrl));
    if (entry.modified) license.append(node("span", tr(CREDIT_WORDS.modified), "credit-modified"));
    item.append(title, author, license);
    if (entry.notes?.length) {
      const notes = node("details", "", "credit-notes");
      notes.append(node("summary", tr(CREDIT_WORDS.changes)));
      for (const note of entry.notes) notes.append(node("p", note));
      item.append(notes);
    }
    list.append(item);
  }

  const content = node("div", "", "episode-credit-scroll");
  content.tabIndex = 0;
  content.setAttribute("role", "region");
  content.setAttribute("aria-labelledby", assets.id);
  content.append(assets, list);
  if (notices) content.append(notices);
  const button = node("button", tr("Back"), "back");
  button.type = "button";
  button.onclick = back;
  const heading = node("h2", tr(CREDITS));
  heading.tabIndex = -1;
  root.replaceChildren(heading, creator, content, button);
  return heading;
}
