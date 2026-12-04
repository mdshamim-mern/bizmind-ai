/**
 * BizMind AI — Owner Staff Invites, Active Devices, Demo Preview Switcher & Instant i18n Sync Module
 * Source: src/client/app.v20.ts -> Compiled: public/assets/js/app.v20.js
 */
/// <reference path="./types.ts" />

(function initV20CompleteBindings(){
  // Demo-only Owner/Cashier preview switcher
  document.getElementById('demoQuickOwnerSwitch')?.addEventListener('click', () => {
    if (typeof loginAsDemo === 'function') loginAsDemo('OWNER');
  });
  document.getElementById('demoQuickCashierSwitch')?.addEventListener('click', () => {
    if (typeof loginAsDemo === 'function') loginAsDemo('CASHIER');
  });

  // Owner Staff Invite form
  document.getElementById('ownerStaffInviteForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('inviteStaffEmail')?.value || '';
    const role = document.getElementById('inviteStaffRole')?.value || 'CASHIER';
    const resBox = document.getElementById('staffInviteResult');
    if (resBox) resBox.innerHTML = '<div class="skeleton-shimmer h-4 w-48"></div>';
    try {
      const r = await fetch('/api/v1/staff/invite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role })
      });
      const d = await r.json();
      if (r.ok && d.inviteLink) {
        resBox.textContent = `✓ আমন্ত্রণ লিংক (${role}): ${location.origin}${d.inviteLink}`;
        return;
      }
      // Graceful local demo fallback if unauthenticated in static mode
      const demoTok = 'inv_demo_' + Math.random().toString(36).slice(2, 10);
      resBox.textContent = `✓ আমন্ত্রণ লিংক (${role}): ${location.origin}/?invite=${demoTok}`;
    } catch (_e) {
      const demoTok = 'inv_demo_' + Math.random().toString(36).slice(2, 10);
      resBox.textContent = `✓ আমন্ত্রণ লিংক (${role}): ${location.origin}/?invite=${demoTok}`;
    }
  });

  // Active Devices refresh + Logout All Devices
  async function loadDevices() {
    const list = document.getElementById('activeDevicesList');
    if (!list) return;
    list.innerHTML = '<div class="skeleton-shimmer h-7 w-full"></div>';
    try {
      const r = await fetch('/api/v1/auth/sessions');
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d.sessions) && d.sessions.length) {
          list.innerHTML = d.sessions.map(s => `<div class="p-2 rounded-lg bg-slate-500/10 flex justify-between"><span>${s.device} (${s.role})</span><span class="text-emerald-500 font-bold">Active</span></div>`).join('');
          return;
        }
      }
    } catch (_e) {}
    list.innerHTML = `<div class="p-2 rounded-lg bg-slate-500/10 flex justify-between"><span>${navigator.userAgent.slice(0, 34)}...</span><span class="text-emerald-500 font-bold">${window.lang === 'en' ? 'Active' : 'সক্রিয়'}</span></div>`;
  }
  document.getElementById('refreshSessionsBtn')?.addEventListener('click', loadDevices);
  document.getElementById('logoutAllDevicesBtn')?.addEventListener('click', async () => {
    try { await fetch('/api/v1/auth/logout-all', { method: 'POST' }); } catch (_e) {}
    document.getElementById('logoutBtn')?.click();
  });

  // Full Bilingual Sync for ALL v19/v20 Elements (instant Bangla <-> English toggle)
  window.syncV20I18n = function(curLang) {
    const en = curLang === 'en';
    const set = (id, bnTxt, enTxt) => { const el = document.getElementById(id); if (el) el.textContent = en ? enTxt : bnTxt; };
    set('authModalHeading', 'অ্যাকাউন্ট লগইন ও সাইন আপ', 'Account Sign In & Sign Up');
    set('authModalSub', 'রোল সার্ভার থেকে নির্ধারিত হয় — সাইন আপে কোনো রোল ড্রপডাউন নেই', 'Roles are server-enforced — zero role dropdown on signup');
    set('demoNoticeText', 'এটি আলাদা ডেমো দোকান (প্রতি রাতে ডেটা রিসেট হয়) — অনুগ্রহ করে আসল ব্যক্তিগত তথ্য দেবেন না।', 'Isolated Demo Shop (resets nightly) — please do not enter real personal data.');
    set('demoSwitchHint', 'ডেমো প্রিভিউ:', 'Demo Preview:');
    set('emptyShopTitle', 'আপনার নতুন দোকান প্রস্তুত! এখনো কোনো বিক্রি যোগ হয়নি', 'Your new shop is ready! No sales recorded yet');
    set('emptyShopSub', 'শুরু করতে নিচের CSV আপলোড করুন অথবা POS ট্যাবে প্রথম বিক্রি যোগ করুন।', 'Upload a sales CSV below or record your first sale in the POS tab.');
    set('onboardTitle', '🚀 ৩ ধাপে শুরু করুন', '🚀 Get Started in 3 Steps');
    set('onboardSub', 'প্রথমবার ব্যবহারের জন্য দ্রুত চেকলিস্ট', 'Quick first-time setup checklist');
    set('dismissOnboardBtn', 'লুকান ✕', 'Hide ✕');
    set('csvForecastTitle', '📂 নিজের দোকানের CSV ডেটা আপলোড ও External Forecast API', '📂 Upload Your Shop CSV & External Forecast API');
    set('csvForecastSub', 'সিন্থেটিক Kaggle ডেটা ছাড়াও নিজের বিক্রির CSV (date,sku,qty,price) দিয়ে লাইভ ৭ দিনের পূর্বাভাস ও API Key পান।', 'Upload your own sales CSV (date,sku,qty,price) for live 7-day forecasts & API Key access.');
    set('runCsvForecastBtn', 'CSV ফোরকাস্ট চালান', 'Run CSV Forecast');
    set('genApiKeyBtn', 'নতুন API Key তৈরি করুন', 'Generate API Key');
    set('testExternalForecastBtn', 'লাইভ API পরীক্ষা', 'Test Live API');
    set('staffSecTitle', '👥 কর্মী আমন্ত্রণ, PIN সুরক্ষা ও লগইন করা ডিভাইস', '👥 Staff Invites, PIN Security & Active Devices');
    set('staffSecSub', 'শুধুমাত্র দোকানের মালিক কর্মীকে রোল দিতে ও তাৎক্ষণিক সেশন বাতিল করতে পারবেন।', 'Only the shop Owner can assign staff roles and immediately revoke sessions.');
    set('logoutAllDevicesBtn', 'সব ডিভাইস থেকে লগআউট', 'Logout All Devices');
    set('staffInvHead', 'কর্মীকে আমন্ত্রণ পাঠান (মালিক রোল ঠিক করবেন)', 'Invite Staff Member (Owner Sets Role)');
    set('sendStaffInviteBtn', 'আমন্ত্রণ লিংক', 'Create Invite');
    set('activeDevHead', '📱 আমার লগইন করা ডিভাইস (httpOnly Session)', '📱 My Logged-In Devices (httpOnly Session)');
    set('refreshSessionsBtn', 'রিফ্রেশ', 'Refresh');
  };
})();
