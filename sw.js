// sw.js — service worker של האפליקציה
importScripts('./app.config.js');
// מכאן נגזרת גרסת האפליקציה שבבאנר.
var CACHE_NAME = self.APP.id + '-v548';

var CORE = [
  './',
  './index.html',
  './app.config.js',
  './core/boot.js',
  './core/sw.js',
  './core/ui.css',
  './core/fonts/heebo-hebrew.woff2',
  './core/fonts/heebo-latin.woff2',
  './core/fonts/frank-ruhl-libre-hebrew.woff2',
  './core/fonts/frank-ruhl-libre-latin.woff2',
  './core/chart.css',
  './app/style.css',
  './core/util.js',
  './core/icons.js',
  './core/periods.js',
  './core/sync.js',
  './core/storage.js',
  './core/mirror.js',
  './core/log.js',
  './core/boot-run.js',
  './core/gauth.js',
  './core/push.js',
  './core/usage.js',
  './core/ui.js',
  './core/rich.js',
  './core/share.js',
  './core/chart.js',
  './core/hebrew.js',
  './app/constants.js',
  './app/icons.js',
  './app/state.js',
  './app/motion.js',
  './core/snap.js',
  './core/datepair.js',
  './core/steps.js',
  './app/domain.js',
  './app/screens/dash.js',
  './app/screens/settings.js',
  './app/screens/student.js',
  './app/screens/txn.js',
  './app/main.js',
  './manifest.json',
  './icons/icon-192.52a6ffcb.png',
  './icons/badge-96.04c6a16a.png',
  './icons/icon-512.0f5e4367.png',
  './icons/icon-maskable-512.17e26215.png',
];

// גרסה נעוצה במדויק ולא major צף — שחרור של הספק שובר את האפליקציה בלי שינוי קוד.
var CDN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.111.0/dist/umd/supabase.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
];

importScripts('./core/sw.js');
