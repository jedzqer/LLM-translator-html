const CACHE_NAME = 'llm-image-translator-v1';
const urlsToCache = [
  '/',
  '/index.html',
  '/translator.js',
  '/manifest.json',
  '/browserconfig.xml'
];

// 移动设备网络状态检测
let isOnline = navigator.onLine;
let networkRetryCount = 0;
const MAX_RETRY_COUNT = 3;

// 安装Service Worker并缓存资源
self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function(cache) {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
});

// 激活Service Worker并清理旧缓存
self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(cacheNames) {
      return Promise.all(
        cacheNames.map(function(cacheName) {
          if (cacheName !== CACHE_NAME) {
            console.log('Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});

// 网络状态监听
self.addEventListener('online', function() {
  isOnline = true;
  networkRetryCount = 0;
  console.log('网络已连接');
});

self.addEventListener('offline', function() {
  isOnline = false;
  console.log('网络已断开，进入离线模式');
});

// 智能缓存策略：针对移动设备优化
self.addEventListener('fetch', function(event) {
  const request = event.request;
  const url = new URL(request.url);
  
  // 跳过非HTTP(S)请求
  if (!request.url.startsWith('http')) {
    return;
  }
  
  // 对于API请求，使用网络优先策略
  if (url.pathname.includes('/v1/') || url.pathname.includes('api')) {
    event.respondWith(networkFirst(request));
    return;
  }
  
  // 对于同源资源，使用缓存优先策略
  if (url.origin === self.location.origin) {
    event.respondWith(cacheFirst(request));
    return;
  }
  
  // 其他请求使用网络优先策略
  event.respondWith(networkFirst(request));
});

// 缓存优先策略
function cacheFirst(request) {
  return caches.match(request)
    .then(function(response) {
      // 如果缓存中有请求的资源，则返回缓存版本
      if (response) {
        return response;
      }
      
      // 否则发起网络请求
      return fetch(request).then(
        function(response) {
          // 检查是否是有效响应
          if(!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }
          
          // 克隆响应，因为响应流只能被消费一次
          var responseToCache = response.clone();
          
          caches.open(CACHE_NAME)
            .then(function(cache) {
              cache.put(request, responseToCache);
            });
          
          return response;
        }
      ).catch(function() {
        // 网络请求失败时，尝试返回缓存的首页
        if (request.destination === 'document') {
          return caches.match('/index.html');
        }
      });
    });
}

// 网络优先策略（适用于API请求）
function networkFirst(request) {
  // 如果离线，直接尝试从缓存获取
  if (!isOnline) {
    return caches.match(request).then(function(response) {
      return response || new Response('{"error": "网络不可用，请检查网络连接"}', {
        status: 503,
        statusText: 'Service Unavailable',
        headers: {'Content-Type': 'application/json'}
      });
    });
  }
  
  // 在线时，先尝试网络请求
  return fetch(request)
    .then(function(response) {
      // 如果响应成功，缓存结果
      if (response && response.status === 200) {
        const responseToCache = response.clone();
        caches.open(CACHE_NAME)
          .then(function(cache) {
            cache.put(request, responseToCache);
          });
      }
      return response;
    })
    .catch(function(error) {
      console.log('网络请求失败，尝试从缓存获取:', error);
      
      // 网络请求失败，尝试从缓存获取
      return caches.match(request)
        .then(function(cachedResponse) {
          if (cachedResponse) {
            return cachedResponse;
          }
          
          // 如果缓存也没有，返回错误响应
          return new Response('{"error": "网络请求失败且无缓存数据"}', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: {'Content-Type': 'application/json'}
          });
        });
    });
}

// 处理后台同步（可选功能）
self.addEventListener('sync', function(event) {
  if (event.tag === 'background-sync') {
    event.waitUntil(doBackgroundSync());
  }
});

// 处理推送通知（可选功能）
self.addEventListener('push', function(event) {
  const options = {
    body: event.data ? event.data.text() : 'LLM图片翻译器有新消息',
    icon: '/manifest.json',
    badge: '/manifest.json',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 1
    },
    actions: [
      {
        action: 'explore',
        title: '查看详情',
        icon: '/manifest.json'
      },
      {
        action: 'close',
        title: '关闭',
        icon: '/manifest.json'
      }
    ]
  };
  
  event.waitUntil(
    self.registration.showNotification('LLM图片翻译器', options)
  );
});

// 后台同步函数（示例）
function doBackgroundSync() {
  // 这里可以添加后台同步逻辑
  return Promise.resolve();
}