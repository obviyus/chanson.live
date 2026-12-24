import type { State } from "../state";
import { ADMIN_TOKEN, PORT, PROVIDER_TOKEN } from "./config";
import { addToBlacklist, ensureTrack, getBlacklist, getTrack, isBlacklisted, removeFromBlacklist } from "./db";
import { closeListener, listenerCount, onListenerMessage, openListener, type ListenerData } from "./listeners";
import { startStream } from "./mediasoup";
import { assets, radioPage } from "./pages";
import { closeProvider, onProviderMessage, openProvider, providerReady, requestNext, type ProviderData } from "./provider";
import { cached, listCached } from "./songs";
import { dropSong, enqueue, nextPacket, nowPlaying, queue, removeRequest, reorder, skip } from "./station";

const ok = () => Response.json({ ok: true });
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const state = (): State => ({ ...nowPlaying(), queue, listeners: listenerCount(), ready: providerReady() });

/** The video a request is about: an id, or a link to it. */
async function videoId(req: Request): Promise<string | undefined> {
  const { url } = await req.json().catch(() => ({})) as { url?: string };
  return url?.trim().match(/^(?:https?:\/\/(?:[\w-]+\.)*(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)))?([\w-]{11})(?:[?&#/]|$)/)?.[1];
}

function hasToken(req: Request, token: string): boolean {
  return token !== "" && req.headers.get("Authorization") === `Bearer ${token}`;
}

function admin<R extends Request>(handler: (req: R) => Response | Promise<Response>) {
  return (req: R) => (hasToken(req, ADMIN_TOKEN) ? handler(req) : fail("unauthorized", 401));
}

async function requestSong(req: Request): Promise<Response> {
  const id = await videoId(req);
  if (!id) return fail("That's not a YouTube video link. Paste a link to a video and try again.");
  if (isBlacklisted(id)) return fail("That song's banned from this station. Try requesting something else.");
  if (!cached.has(id) && !providerReady()) return fail("Can't fetch new songs right now. Request one played before, or try again later.");
  const track = ensureTrack(id);
  enqueue(track);
  requestNext();
  return Response.json({ ok: true, track });
}

/** Everything the admin's drawers show. */
function listSongs(): Response {
  const describe = (source_id: string) => {
    const { title = source_id, uploader = null } = getTrack(source_id) ?? {};
    return { source_id, title, uploader };
  };
  const banned = getBlacklist();
  return Response.json({ saved: listCached().map((song) => song.source_id).filter((id) => !banned.includes(id)).map(describe), banned: banned.map(describe) });
}

async function reorderQueue(req: Request): Promise<Response> {
  const ids: unknown = await req.json().catch(() => null);
  if (!Array.isArray(ids) || !ids.every(Number.isInteger)) return fail("That's not an order for the queue.");
  reorder(ids);
  return ok();
}

function ban({ params: { id } }: Bun.BunRequest<"/api/admin/banned/:id">): Response {
  if (!/^[\w-]{11}$/.test(id)) return fail("That's not a video ID.");
  addToBlacklist(id);
  dropSong(id);
  if (nowPlaying().track?.source_id === id) skip();
  return ok();
}

type SocketData = ListenerData | ProviderData;

function upgrade(req: Request, server: Bun.Server<SocketData>, data: SocketData): Response | undefined {
  return server.upgrade(req, { data }) ? undefined : new Response("WebSocket upgrade failed", { status: 400 });
}

function isProvider(ws: Bun.ServerWebSocket<SocketData>): ws is Bun.ServerWebSocket<ProviderData> {
  return ws.data.role === "provider";
}

/** The page reconnects by itself, so a fresh start is the way out of any error. */
const dropListener = (ws: Bun.ServerWebSocket<SocketData>) => (error: unknown) => {
  console.error("[listener]", error);
  ws.close();
};

const server = Bun.serve<SocketData>({
  port: PORT,
  routes: {
    "/": () => radioPage(state()),
    "/admin": () => Response.redirect("/"), // where it used to be
    ...assets,
    "/favicon.ico": assets["/icon.svg"]!,
    "/health": () => new Response("ok"),
    "/ws": (req: Request, server: Bun.Server<SocketData>) => upgrade(req, server, { role: "listener", playing: false }),
    "/provider": (req: Request, server: Bun.Server<SocketData>) => hasToken(req, PROVIDER_TOKEN)
      ? upgrade(req, server, { role: "provider", seen: Date.now() })
      : new Response("Unauthorized", { status: 401 }),
    "/api/state": () => Response.json(state()),
    "/api/queue": { POST: requestSong },
    "/api/admin": admin(listSongs),
    "/api/admin/skip": { POST: admin(() => (skip(), ok())) },
    "/api/admin/queue": { PUT: admin(reorderQueue) },
    "/api/admin/queue/:id": {
      DELETE: admin((req: Bun.BunRequest<"/api/admin/queue/:id">) => (removeRequest(Number(req.params.id)), ok())),
    },
    "/api/admin/banned/:id": {
      PUT: admin(ban),
      DELETE: admin((req: Bun.BunRequest<"/api/admin/banned/:id">) => (removeFromBlacklist(req.params.id), ok())),
    },
  },
  fetch: () => new Response("Not Found", { status: 404 }),
  websocket: {
    open(ws) {
      if (isProvider(ws)) return openProvider(ws);
      openListener(ws as Bun.ServerWebSocket<ListenerData>, state()).catch(dropListener(ws));
    },
    message(ws, message) {
      if (isProvider(ws)) return onProviderMessage(ws, message);
      onListenerMessage(ws as Bun.ServerWebSocket<ListenerData>, String(message)).catch(dropListener(ws));
    },
    close(ws) {
      if (isProvider(ws)) closeProvider(ws);
      else closeListener(ws as Bun.ServerWebSocket<ListenerData>);
    },
  },
});

startStream(nextPacket);
console.log(`[server] listening on http://localhost:${server.port}`);
