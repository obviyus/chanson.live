/** Controls for whoever has the password. They sit on the radio itself and show once this browser has the right one saved. */
import type { QueuedTrack, Track } from "../state";

interface Song { source_id: string; title: string; uploader: string | null }
interface Radio {
  current(): Track | null;
  /** Shows the queue in this order until the server says otherwise. */
  order(ids: number[]): void;
  say(text: string): void;
  clack(strength: number, pitch?: number): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = "chanson-admin-token";
const { classList } = document.documentElement;
const icon = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const GRIP = icon("M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"), BAN = icon("M5.6 5.6l12.8 12.8M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0"), REMOVE = icon("M6 6l12 12M18 6L6 18");

const signedIn = () => classList.contains("admin");
function sign(on: boolean): void {
  classList.toggle("admin", on);
  $("lock").title = on ? "Sign out" : "Admin";
  $("lock").setAttribute("aria-label", $("lock").title);
}

async function call<T>(path: string, method = "GET", body?: unknown, key = localStorage.getItem(KEY)): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method, body: JSON.stringify(body), headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  });
  const data = await response.json();
  if (response.status === 401) {
    sign(false);
    throw new Error("That password didn't work. Try again.");
  }
  if (!response.ok) throw new Error(data.error);
  return data;
}

function button(content: string, label: string, onclick?: () => void): HTMLButtonElement {
  const made = Object.assign(document.createElement("button"), { type: "button", innerHTML: content, title: label, onclick });
  made.setAttribute("aria-label", label);
  return made;
}

function row({ title, uploader }: Song, ...buttons: HTMLButtonElement[]): HTMLElement {
  const item = document.createElement("li"), text = document.createElement("div");
  text.append(title, Object.assign(document.createElement("small"), { textContent: uploader ?? "" }));
  item.append(text, ...buttons);
  return item;
}

export function admin({ current, order, say, clack }: Radio) {
  const queue = $("queue"), find = $<HTMLInputElement>("find"), login = $<HTMLDialogElement>("login"), password = $<HTMLInputElement>("password");

  async function refresh(key?: string): Promise<void> {
    const { saved, banned } = await call<{ saved: Song[]; banned: Song[] }>("admin", "GET", undefined, key);
    $("saved").replaceChildren(...saved.map((song) => row(song,
      button("Queue", `Queue ${song.title}`, () => run(() => call("queue", "POST", { url: song.source_id }))),
      button(BAN, `Ban ${song.title}`, () => ban(song.source_id)))));
    $("banned").replaceChildren(...banned.map((song) => row(song,
      button("Allow", `Allow ${song.title}`, () => run(() => call(`admin/banned/${song.source_id}`, "DELETE"))))));
    $("savedCount").textContent = String(saved.length);
    $("bannedCount").textContent = String(banned.length);
    filter();
  }

  /** Does something, then shows the drawers as they now are, or what went wrong. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    clack(0.6);
    try {
      await action();
      await refresh();
      return true;
    } catch (error) {
      say((error as Error).message);
      return false;
    }
  }
  const ban = async (id: string) => await run(() => call(`admin/banned/${id}`, "PUT")) && say("Banned. You can undo that under Banned songs.");

  function filter(): void {
    const words = find.value.toLowerCase();
    for (const item of $("saved").children) (item as HTMLElement).hidden = !item.firstChild!.textContent!.toLowerCase().includes(words);
  }
  find.oninput = filter;
  for (const drawer of document.querySelectorAll<HTMLDetailsElement>("details")) drawer.ontoggle = () => drawer.open && void refresh().catch(() => {});

  $("next").onclick = () => run(() => call("admin/skip", "POST"));
  $("ban").onclick = () => { const track = current(); if (track) void ban(track.source_id); };

  $("lock").onclick = () => {
    if (!signedIn()) return login.showModal();
    localStorage.removeItem(KEY);
    sign(false);
  };
  $("cancel").onclick = () => login.close();
  login.onclose = () => { password.value = $("wrong").textContent = ""; };
  login.querySelector("form")!.onsubmit = async (event) => {
    event.preventDefault();
    const key = password.value.trim();
    try {
      await refresh(key);
      localStorage.setItem(KEY, key);
      sign(true);
      login.close();
    } catch (error) {
      $("wrong").textContent = (error as Error).message;
    }
  };
  if (localStorage.getItem(KEY)) refresh().then(() => sign(true), () => {});

  // ---------- moving songs in the queue ----------

  const ids = () => [...queue.children].map((item) => Number((item as HTMLElement).dataset.id));
  let held: HTMLElement | null = null;

  /** Swaps a song with its neighbour. The neighbour is the one that moves, so the song stays in your hand. */
  function swap(item: HTMLElement, down: boolean): boolean {
    const other = (down ? item.nextElementSibling : item.previousElementSibling) as HTMLElement | null;
    if (!other) return false;
    const from = other.offsetTop;
    if (down) item.before(other); else item.after(other);
    other.animate([{ translate: `0 ${from - other.offsetTop}px` }, { translate: "0" }], { duration: 180, easing: "ease-out" });
    clack(0.3, 1.8);
    return true;
  }

  async function save(before: number[]): Promise<void> {
    const after = ids();
    order(after);
    if (String(after) === String(before)) return;
    if (!await run(() => call("admin/queue", "PUT", after))) order(before);
  }

  function lift(item: HTMLElement, event: PointerEvent): void {
    const target = event.target as Element, grip = target.closest(".grip");
    // A mouse can take the whole case. A finger uses the grip, because anywhere else it scrolls the page.
    if (!signedIn() || held || event.button !== 0 || (event.pointerType === "mouse" ? !grip && target.closest("button") : !grip)) return;
    event.stopPropagation(); // not for the wires
    const before = ids();
    let from = event.pageY, by = 0;
    held = item;
    item.setPointerCapture(event.pointerId);
    item.classList.add("held");
    item.onpointermove = ({ pageY }) => {
      const height = item.offsetHeight - 1;
      by = pageY - from;
      while (Math.abs(by) > height / 2 && swap(item, by > 0)) {
        from += Math.sign(by) * height;
        by = pageY - from;
      }
      item.style.translate = `0 ${by}px`;
    };
    item.onlostpointercapture = () => {
      item.onpointermove = item.onlostpointercapture = held = null;
      item.classList.remove("held");
      item.style.translate = "";
      item.animate([{ translate: `0 ${by}px` }, { translate: "0" }], { duration: 160, easing: "ease-out" });
      clack(0.5);
      void save(before);
    };
  }

  return {
    /** While a song is in your hand, the queue stays as it is. */
    busy: () => held !== null,
    /** Puts the controls on a case in the queue. They show only when signed in. */
    equip(item: HTMLElement, { queue_id, source_id }: QueuedTrack): void {
      const tools = document.createElement("div"), grip = button(GRIP, "Move: drag, or use the arrow keys");
      tools.className = "tools staff";
      grip.className = "grip";
      grip.onkeydown = (event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const before = ids();
        if (swap(item, event.key === "ArrowDown")) void save(before);
      };
      tools.append(grip, button(BAN, "Ban", () => ban(source_id)), button(REMOVE, "Remove from the queue", () => run(() => call(`admin/queue/${queue_id}`, "DELETE"))));
      item.append(tools);
      item.onpointerdown = (event) => lift(item, event);
    },
  };
}
