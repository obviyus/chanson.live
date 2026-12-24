import { normalizeYouTubeUrl } from "../youtube";
import type { State } from "../state";
import { ADMIN_TOKEN, PORT, PROVIDER_TOKEN } from "./config";
import { addToBlacklist, ensureTrack, getBlacklist, getTrack, isBlacklisted, removeFromBlacklist } from "./db";
import { closeListener, listenerCount, onListenerMessage, openListener, type ListenerData } from "./listeners";
import { startStream } from "./mediasoup";
import { adminPage, assets, radioPage } from "./pages";
import { closeProvider, onProviderMessage, openProvider, providerReady, requestNext, type ProviderData } from "./provider";
import { cached, listCached } from "./songs";
import { dropSong, enqueue, nextPacket, nowPlaying, queue, skip } from "./station";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const state = (): State => ({ ...nowPlaying(), queue, listeners: listenerCount(), ready: providerReady() });
const readJson = (req: Request) => req.json().catch(() => ({})) as Promise<Record<string, string | undefined>>;

function hasToken(req: Request, token: string): boolean {
  return token !== "" && req.headers.get("Authorization") === `Bearer ${token}`;
}

function admin<R extends Request>(handler: (req: R) => Response | Promise<Response>) {
  return (req: R) => (hasToken(req, ADMIN_TOKEN) ? handler(req) : fail("unauthorized", 401));
}

async function requestSong(req: Request): Promise<Response> {
  const { url, requested_by } = await readJson(req);
  const video = normalizeYouTubeUrl(url ?? "");
  if (!video) return fail("That's not a YouTube video link. Paste a link to a video and try again.");
  if (isBlacklisted(video.id)) return fail("That song's banned from this station. Try requesting something else.");
  if (!cached.has(video.id) && !providerReady()) return fail("Can't fetch new songs right now. Request one played before, or try again later.");
  const track = ensureTrack(video.id, video.url);
  enqueue(track, requested_by ?? null);
  requestNext();
  return Response.json({ ok: true, track });
}

async function blacklistSong(req: Request): Promise<Response> {
  const { url, source_id, reason } = await readJson(req);
  const video = normalizeYouTubeUrl(url?.trim() || source_id || "");
  if (!video) return fail("That's not a YouTube link or video ID.");
  const entry = addToBlacklist(video.id, url ? video.url : null, reason?.trim() || null);
  dropSong(video.id);
  return Response.json({ ok: true, entry });
}

function listCache(): Response {
  const blacklist = new Set(getBlacklist().map((entry) => entry.source_id));
  return Response.json({
    items: listCached().map((file) => {
      const track = getTrack(file.source_id);
      return {
        ...file,
        source_url: track?.source_url ?? null,
        title: track?.title ?? "Unknown",
        uploader: track?.uploader ?? null,
        duration_sec: track?.duration_sec ?? null,
        blacklisted: blacklist.has(file.source_id),
      };
    }),
  });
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
    "/admin": () => adminPage(),
    ...assets,
    "/favicon.ico": assets["/icon.svg"]!,
    "/health": () => new Response("ok"),
    "/ws": (req: Request, server: Bun.Server<SocketData>) => upgrade(req, server, { role: "listener", playing: false }),
    "/provider": (req: Request, server: Bun.Server<SocketData>) => hasToken(req, PROVIDER_TOKEN)
      ? upgrade(req, server, { role: "provider", seen: Date.now() })
      : new Response("Unauthorized", { status: 401 }),
    "/api/state": () => Response.json(state()),
    "/api/queue": { POST: requestSong },
    "/api/skip": {
      POST: () => {
        skip();
        return Response.json({ ok: true });
      },
    },
    "/api/admin/cache": admin(listCache),
    "/api/admin/blacklist": { GET: admin(() => Response.json({ blacklist: getBlacklist() })), POST: admin(blacklistSong) },
    "/api/admin/blacklist/:id": {
      DELETE: admin((req: Bun.BunRequest<"/api/admin/blacklist/:id">) => {
        removeFromBlacklist(req.params.id);
        return Response.json({ ok: true });
      }),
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
