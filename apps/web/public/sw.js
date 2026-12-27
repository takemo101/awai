// 一度読んだものを端末に置き、通信できないときや、次の訪問で使う（docs/decisions/0030）。
// - assets/（名前に中身のハッシュが入る）と認識モデル：置いてあれば、取り直さない
// - ほか（ページ・声・効果音・曲。同じ名前で中身が変わる）：変わっていないかを確かめてから返し、
//   通信できなければ置いてあるものを返す（直した音が、古いまま鳴らないように）
const CACHE = "awai-files";
/** src/model-cache.ts と同じ名前 */
const MODEL_CACHE = "awai-model";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.method !== "GET" || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  if (path.startsWith("models/")) event.respondWith(modelFirst(request));
  else if (path.startsWith("assets/")) event.respondWith(cacheFirst(request));
  else event.respondWith(networkFirst(request));
});

// 初回の訪問では、このワーカーが動き出す前に読んだ分がある。画面の側から名前をもらって、足りない分を置く
self.addEventListener("message", (event) => event.waitUntil(addMissing(event.data)));

async function addMissing(urls) {
  const scope = self.registration.scope;
  for (const url of urls) {
    if (!url.startsWith(scope) || url.startsWith(`${scope}models/`)) continue;
    if (!(await lookup(url, { cacheName: CACHE }))) {
      await caches
        .open(CACHE)
        .then((cache) => cache.add(url))
        .catch(() => {});
    }
  }
}

/** 置き場が壊れていても、通信で遊べるように、読めなければ「ない」とする */
const lookup = (request, options) => caches.match(request, options).catch(() => undefined);

/** 成功した応答だけを置く。置けなくても（容量など）、応答は返す */
async function keep(request, response) {
  if (response.status === 200) {
    const copy = response.clone();
    await caches
      .open(CACHE)
      .then((cache) => cache.put(request, copy))
      .catch(() => {});
  }
  return response;
}

async function networkFirst(request) {
  const page = request.mode === "navigate";
  try {
    // no-cache：手元の控えが新しくても、変わっていないかは確かめる（変わっていなければ、本体は送られない）
    return await keep(request, await fetch(request, page ? undefined : { cache: "no-cache" }));
  } catch (error) {
    const hit = await lookup(request, { cacheName: CACHE, ignoreSearch: page });
    if (hit) return hit;
    throw error;
  }
}

async function cacheFirst(request) {
  return (await lookup(request, { cacheName: CACHE })) ?? keep(request, await fetch(request));
}

/** モデルは画面の側が置く（大きいので、ここでは二重に置かない） */
async function modelFirst(request) {
  return (await lookup(request.url, { cacheName: MODEL_CACHE })) ?? fetch(request);
}
