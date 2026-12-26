---
layout: compress
permalink: '/sw.js'
# Waidroc PWA cache policy: fresh HTML and branding, offline fallback.
---

self.importScripts('{{ "/assets/js/data/swcache.js" | relative_url }}');

const cacheName = 'chirpy-{{ "now" | date: "%Y%m%d.%H%M%S" }}-fresh';
const brandingPath = new URL('assets/img/favicons/', self.registration.scope).pathname;
const legacyFiles = ['android-chrome-256x256.(old)png', 'favicon(old).ico', 'wallhaven-4gwmj3.jpg'];

function shouldCache(request) {
    const url = new URL(request.url);
    return request.method === 'GET' &&
        allowedDomains.includes(url.host) &&
        !denyUrls.includes(request.url);
}

async function remember(cache, request, response) {
    if (response.ok || response.type === 'opaque') {
        try {
            await cache.put(request, response.clone());
        } catch (error) {
            /* A full or disabled cache must not break navigation. */
        }
    }
    return response;
}

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(cacheName);
        const currentResources = resource.filter(path =>
            !legacyFiles.some(name => new URL(path, self.registration.scope).pathname.endsWith('/' + name)));
        await Promise.allSettled(currentResources.map(path =>
            cache.add(new Request(new URL(path, self.registration.scope), { cache: 'reload' }))));
        /* Do not leave existing readers on an obsolete worker. */
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key.startsWith('chirpy-') && key !== cacheName)
            .map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});

self.addEventListener('message', event => {
    if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (!shouldCache(request)) return;
    const url = new URL(request.url);
    const freshFirst = url.origin === self.location.origin &&
        (request.mode === 'navigate' || url.pathname.startsWith(brandingPath));

    event.respondWith((async () => {
        const cache = await caches.open(cacheName);
        if (freshFirst) {
            try {
                return await remember(cache, request, await fetch(request, { cache: 'no-cache' }));
            } catch (error) {
                const offline = await cache.match(request);
                if (offline) return offline;
                throw error;
            }
        }
        const cached = await cache.match(request);
        return cached || await remember(cache, request, await fetch(request));
    })());
});
