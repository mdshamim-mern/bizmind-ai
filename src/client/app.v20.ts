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

  function getAuthHeaders(extra) {
    const h = Object.assign({}, extra || {});
    try {
      const raw = window.localStorage.getItem('bizmind_session');
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.token) h['Authorization'] = 'Bearer ' + s.token;
      }
    } catch (_e) {}
    return h;
  }

  // Owner Staff Invite form (sends real Bearer token + shows Copy Link button)
  document.getElementById('ownerStaffInviteForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('inviteStaffEmail')?.value || '';
    const role = document.getElementById('inviteStaffRole')?.value || 'CASHIER';
    const resBox = document.getElementById('staffInviteResult');
    if (resBox) resBox.innerHTML = '<div class="skeleton-shimmer h-4 w-48"></div>';
    try {
      const r = await fetch('/api/v1/staff/invite', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email, role })
      });
      const d = await r.json();
      if (r.ok && d.inviteLink) {
        const fullUrl = `${location.origin}${d.inviteLink}`;
        resBox.innerHTML = `<div class="flex flex-wrap items-center gap-2 mt-1"><span class="font-bold">✓ আমন্ত্রণ লিংক (${role}):</span><a href="${fullUrl}" class="underline text-indigo-500 break-all">${fullUrl}</a><button type="button" id="copyInviteLinkBtn" class="px-2 py-0.5 rounded-lg bg-emerald-600 text-white font-bold text-[10px]">কপি করুন</button></div>`;
        document.getElementById('copyInviteLinkBtn')?.addEventListener('click', () => {
          navigator.clipboard?.writeText(fullUrl).catch(() => {});
          const b = document.getElementById('copyInviteLinkBtn');
          if (b) b.textContent = 'কপি হয়েছে ✓';
        });
        return;
      }
      resBox.textContent = d.error || 'আমন্ত্রণ তৈরি করতে ইমেইল দিয়ে Owner অ্যাকাউন্টে লগইন করুন।';
    } catch (_e) {
      resBox.textContent = 'সার্ভারে সংযোগ করা যায়নি।';
    }
  });

  // Auto-handle ?invite=inv_... link when opened by invited staff!
  async function checkIncomingStaffInvite() {
    const params = new URLSearchParams(window.location.search);
    const invTok = params.get('invite');
    if (!invTok || !invTok.startsWith('inv_')) return;
    try {
      const r = await fetch(`/api/v1/staff/invite/${encodeURIComponent(invTok)}`);
      const d = await r.json();
      if (!r.ok || !d.ok) {
        alert(d.error || 'আমন্ত্রণ লিংক অবৈধ বা মেয়াদ শেষ।');
        window.history.replaceState({}, '', '/');
        return;
      }
      const existing = document.getElementById('acceptInviteModal');
      if (existing) existing.remove();
      const modal = document.createElement('div');
      modal.id = 'acceptInviteModal';
      modal.className = 'fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4';
      modal.innerHTML = `
        <div class="glass-chrome border rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
          <div class="flex items-center justify-between border-b border-slate-500/25 pb-3">
            <div>
              <h3 class="font-extrabold text-base">🎟️ কর্মী আমন্ত্রণ গ্রহণ করুন</h3>
              <p class="text-[11px] text-muted mt-0.5">মালিক নির্ধারিত রোল সার্ভার থেকে লক করা আছে</p>
            </div>
            <button type="button" id="closeInviteAcceptBtn" class="w-8 h-8 rounded-full bg-slate-500/20 font-bold text-xs">✕</button>
          </div>
          <div class="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs space-y-1">
            <div><b>ইমেইল:</b> ${d.email}</div>
            <div><b>নির্ধারিত রোল (লকড):</b> <span class="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-extrabold text-[10px]">${d.role}</span></div>
          </div>
          <form id="acceptStaffInviteForm" class="space-y-3">
            <div>
              <label class="text-[11px] font-bold block mb-1">আপনার নাম</label>
              <input type="text" id="invStaffName" required placeholder="রানা মিয়া" class="w-full min-h-[42px] px-3 rounded-xl glass-input text-xs"/>
            </div>
            <div>
              <label class="text-[11px] font-bold block mb-1">নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)</label>
              <input type="password" id="invStaffPass" required minlength="8" placeholder="কমপক্ষে ৮ অক্ষর" class="w-full min-h-[42px] px-3 rounded-xl glass-input text-xs"/>
            </div>
            <div>
              <label class="text-[11px] font-bold block mb-1">কাউন্টার PIN (ঐচ্ছিক, ৪-৬ সংখ্যা)</label>
              <input type="text" id="invStaffPin" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" placeholder="যেমন: 2468" class="w-full min-h-[42px] px-3 rounded-xl glass-input text-xs"/>
            </div>
            <div id="invAcceptErr" class="hidden text-xs p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-500 font-bold"></div>
            <button type="submit" class="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-500 text-white font-extrabold text-xs shadow-md">অ্যাকাউন্ট চালু করুন (${d.role})</button>
          </form>
        </div>`;
      document.body.appendChild(modal);
      document.getElementById('closeInviteAcceptBtn')?.addEventListener('click', () => {
        modal.remove();
        window.history.replaceState({}, '', '/');
      });
      document.getElementById('acceptStaffInviteForm')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const errBox = document.getElementById('invAcceptErr');
        if (errBox) errBox.classList.add('hidden');
        try {
          const resp = await fetch('/api/v1/staff/accept-invite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              token: invTok,
              name: document.getElementById('invStaffName').value,
              password: document.getElementById('invStaffPass').value,
              pin: document.getElementById('invStaffPin').value || undefined,
            })
          });
          const out = await resp.json();
          if (!resp.ok) {
            if (errBox) { errBox.textContent = out.error || 'ত্রুটি হয়েছে।'; errBox.classList.remove('hidden'); }
            return;
          }
          modal.remove();
          window.history.replaceState({}, '', '/');
          if (typeof window.applySessionUser === 'function') {
            window.applySessionUser(out.user, out.token);
          }
        } catch (_err) {
          if (errBox) { errBox.textContent = 'সার্ভারে সংযোগ করা যায়নি।'; errBox.classList.remove('hidden'); }
        }
      });
    } catch (_e) {}
  }
  setTimeout(checkIncomingStaffInvite, 250);

  // Active Devices refresh + Logout All Devices
  async function loadDevices() {
    const list = document.getElementById('activeDevicesList');
    if (!list) return;
    list.innerHTML = '<div class="skeleton-shimmer h-7 w-full"></div>';
    try {
      const r = await fetch('/api/v1/auth/sessions', { headers: getAuthHeaders() });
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
    try { await fetch('/api/v1/auth/logout-all', { method: 'POST', headers: getAuthHeaders() }); } catch (_e) {}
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
