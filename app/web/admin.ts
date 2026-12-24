import type { State } from "../state";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const value = (id: string) => $<HTMLInputElement>(id).value.trim();
const KEY = "chanson-admin-token";

interface Song { source_id: string; title: string; uploader: string | null }
interface Cached extends Song { size_bytes: number; blacklisted: boolean }
interface Blocked { source_id: string; reason: string | null }

async function call<T>(path: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method, body: body && JSON.stringify(body),
    headers: { Authorization: `Bearer ${localStorage.getItem(KEY)}`, "Content-Type": "application/json" },
  });
  const data = await response.json();
  if (response.status === 401) throw new Error("That password didn't work. Try again.");
  if (!response.ok) throw new Error(data.error);
  return data;
}

function row(id: string, title: string, detail: string, action: string, onclick: () => Promise<unknown>): HTMLElement {
  const item = document.createElement("li"), text = document.createElement("div");
  const link = Object.assign(document.createElement("a"), { href: `https://www.youtube.com/watch?v=${id}`, textContent: title });
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: action, onclick: () => attempt(onclick) });
  button.setAttribute("aria-label", `${action} ${title}`);
  text.append(link, Object.assign(document.createElement("small"), { textContent: detail }));
  item.append(text, button);
  return item;
}

const block = (song: { url?: string; source_id?: string; reason?: string }) => () => call("admin/blacklist", "POST", song);

async function refresh(): Promise<void> {
  const [{ queue }, { items }, { blacklist }] = await Promise.all([
    call<State>("state"), call<{ items: Cached[] }>("admin/cache"), call<{ blacklist: Blocked[] }>("admin/blacklist"),
  ]);
  $("login").hidden = true;
  $("cabinet").hidden = false;
  const songRow = (song: Song, detail: string) => row(song.source_id, song.title, detail, "Block", block({ source_id: song.source_id }));
  $("queue").replaceChildren(...queue.map((song) => songRow(song, song.uploader ?? "")));
  $("cache").replaceChildren(...items.filter((song) => !song.blacklisted)
    .map((song) => songRow(song, `${song.uploader ?? "Unknown"}, ${(song.size_bytes / 1e6).toFixed(1)} MB`)));
  const names = new Map(items.map((song) => [song.source_id, song.title]));
  $("blocked").replaceChildren(...blacklist.map(({ source_id, reason }) =>
    row(source_id, names.get(source_id) ?? source_id, reason ?? "", "Unblock", () => call(`admin/blacklist/${source_id}`, "DELETE"))));
}

/** Runs an action, then shows the cabinet as it now is, or what went wrong. */
async function attempt(action?: () => Promise<unknown>): Promise<boolean> {
  try {
    await action?.();
    await refresh();
    $("notice").textContent = "";
    return true;
  } catch (error) {
    $("notice").textContent = (error as Error).message;
    return false;
  }
}

$<HTMLFormElement>("login").onsubmit = (event) => {
  event.preventDefault();
  localStorage.setItem(KEY, value("password"));
  void attempt();
};
$<HTMLFormElement>("block").onsubmit = async (event) => {
  event.preventDefault();
  if (await attempt(block({ url: value("link"), reason: value("reason") }))) (event.target as HTMLFormElement).reset();
};
if (localStorage.getItem(KEY)) void attempt();
