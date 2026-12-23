// 迫撃砲 射撃記録・弾着図 Service Worker
// アプリを更新した際は、下の CACHE_VERSION を必ず書き換えてください（例: v1.0.0 -> v1.0.1）
const CACHE_VERSION = 'v1.0.0';
const CACHE_NAME = `mortar-fire-record-${CACHE_VERSION}`;

// オフライン動作用に事前キャッシュするファイル一覧（GitHub Pagesのサブディレクトリ対応のため相対パス）
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

// インストール時：最新ファイルをネットワークから強制取得してキャッシュ
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.all(
        PRECACHE_ASSETS.map((url) =>
          fetch(new Request(url, { cache: 'reload' }))
            .then((response) => {
              if (!response.ok) {
                throw new Error(`Failed to fetch ${url}: ${response.status}`);
              }
              return cache.put(url, response);
            })
        )
      );
    })
  );
  // ※更新バナー（「今すぐ更新」）を表示させるため、ここでは skipWaiting() を自動で呼ばない
});

// アクティベート時：古いバージョンのキャッシュを削除し、すぐに制御を開始
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// アプリ本体（index.html）からのメッセージを受信
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  const type = typeof data === 'string' ? data : data.type;

  // 「今すぐ更新」ボタン押下時に待機中の新SWを即時適用
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  // 「キャッシュクリア再読込」ボタン押下時に全キャッシュを削除
  if (type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
    );
  }
});

// リクエスト処理：キャッシュ優先（圏外・弱電波でも即座に起動）＋ネットワークフォールバック
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // GET以外・外部オリジン・拡張機能スキーム等は対象外
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => {
          // オフライン時の画面遷移はキャッシュ済み index.html を返す
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline', {
            status: 503,
            statusText: 'Service Unavailable'
          });
        });
    })
  );
});
