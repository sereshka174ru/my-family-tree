import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'family-shell',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const files = [
          '/',
          '/manifest.webmanifest',
          '/icon-192.png',
          '/icon-512.png',
          ...Object.keys(bundle)
            .filter((k) => k.startsWith('assets/'))
            .map((k) => '/' + k),
        ]
        const version = 'family-' + files.filter((k) => k.endsWith('.js')).join('|')
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `
 const files=${JSON.stringify(files)}, key=${JSON.stringify(version)}
 self.addEventListener('install',event=>event.waitUntil(caches.open(key).then(cache=>cache.addAll(files))))
 self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('family-')&&k!==key).map(k=>caches.delete(k))))))
 self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url)
 if(event.request.method!=='GET'||url.origin!==location.origin)return
 if(event.request.mode==='navigate')event.respondWith(fetch(event.request).catch(()=>caches.match('/')))
 else if(files.includes(url.pathname)&&!url.search)event.respondWith(caches.match(event.request).then(r=>r||fetch(event.request)))
 })`,
        })
      },
    },
  ],
})
