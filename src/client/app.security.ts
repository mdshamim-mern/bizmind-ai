/**
 * BizMind AI — Hardened Auth, Staff PIN Login, CSV Forecast, API Key & Live /health Module
 * Source: src/client/app.security.ts -> Compiled: public/assets/js/app.security.js
 */
/// <reference path="./types.ts" />

(function initV19HardenedFeatures(){
  // 1. Live /health check wired to footer status pill (honest status, never fake)
  async function checkRealHealth(){
    const hp = document.getElementById('footerHealthPill') || document.querySelector('[data-health-pill]');
    if(!hp) return;
    const t0 = performance.now();
    try{
      const r = await fetch('/health', { cache: 'no-store' });
      const d = await r.json();
      const ms = Math.round(performance.now() - t0);
      if(r.ok && d.status === 'ok'){
        hp.textContent = (window.lang === 'en')
          ? `● Server Online (${ms}ms · ${d.aiMode})`
          : `● সার্ভার চালু (${ms}ms · লাইভ /health)`;
      } else {
        hp.textContent = (window.lang === 'en') ? '● Server Degraded' : '● সার্ভার সতর্কতা';
      }
    }catch(_e){
      hp.textContent = (window.lang === 'en') ? '● Offline / Static Mode' : '● অফলাইন মোড (সার্ভার সংযোগ নেই)';
    }
  }
  setTimeout(checkRealHealth, 400);

  // 2. Auth Modal Tab Switching (Email Login / Owner Signup / Staff PIN)

  // Password visibility eye toggle
  document.querySelectorAll('.pass-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-pass');
      const inp = targetId ? document.getElementById(targetId) : null;
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁️';
    });
  });

  const tabBtns = document.querySelectorAll('.auth-tab-btn');
  const forms = {
    email: document.getElementById('realLoginForm'),
    signup: document.getElementById('realSignupForm'),
    pin: document.getElementById('staffPinForm'),
  };
  const fb = document.getElementById('authFeedbackBox');
  function showAuthMsg(msg, ok){
    if(!fb) return;
    fb.className = 'text-xs p-3 rounded-xl border ' + (ok ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300' : 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-300');
    fb.textContent = msg;
    fb.classList.remove('hidden');
  }
  tabBtns.forEach(btn => btn.addEventListener('click', () => {
    const t = btn.getAttribute('data-auth-tab');
    tabBtns.forEach(b => { b.classList.remove('bg-indigo-600','text-white'); });
    btn.classList.add('bg-indigo-600','text-white');
    Object.keys(forms).forEach(k => forms[k] && forms[k].classList.toggle('hidden', k !== t));
    if(fb) fb.classList.add('hidden');
  }));

  if(forms.email){
    forms.email.addEventListener('submit', async (e) => {
      e.preventDefault();
      try{
        const r = await fetch('/api/v1/auth/login', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ email: document.getElementById('authLoginEmail').value, password: document.getElementById('authLoginPass').value })
        });
        const d = await r.json();
        if(!r.ok){ showAuthMsg(d.error || 'ইমেইল বা পাসওয়ার্ড ভুল।', false); return; }
        showAuthMsg(`স্বাগতম ${d.user.name}! (${d.user.role})`, true);
        if(typeof window.applySessionUser === 'function') window.applySessionUser(d.user, d.token);
        setTimeout(() => document.getElementById('loginModal')?.classList.add('hidden'), 600);
      }catch(_err){ showAuthMsg('সার্ভারে সংযোগ করা যায়নি।', false); }
    });
  }

  if(forms.signup){
    forms.signup.addEventListener('submit', async (e) => {
      e.preventDefault();
      try{
        const r = await fetch('/api/v1/auth/signup', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({
            name: document.getElementById('authSignName').value,
            shopName: document.getElementById('authSignShop').value,
            email: document.getElementById('authSignEmail').value,
            password: document.getElementById('authSignPass').value,
            acceptedTerms: document.getElementById('authAcceptTerms').checked,
          })
        });
        const d = await r.json();
        if(!r.ok){ showAuthMsg(d.error || 'সাইন আপ ব্যর্থ হয়েছে।', false); return; }
        showAuthMsg(`অভিনন্দন! আপনার দোকান তৈরি হয়েছে (Role: OWNER)। ইমেইল যাচাই লিংক পাঠানো হয়েছে।`, true);
        if(typeof window.applySessionUser === 'function') setTimeout(() => window.applySessionUser({ ...d.user, hasExistingData: false }, d.token), 450);
      }catch(_err){ showAuthMsg('সার্ভারে সংযোগ করা যায়নি।', false); }
    });
  }

  if(forms.pin){
    forms.pin.addEventListener('submit', async (e) => {
      e.preventDefault();
      try{
        const r = await fetch('/api/v1/auth/pin-login', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ pin: document.getElementById('staffPinInput').value })
        });
        const d = await r.json();
        if(!r.ok){ showAuthMsg(d.error || 'ভুল PIN।', false); return; }
        showAuthMsg(`PIN যাচাই সফল: ${d.user.name} (${d.user.role})`, true);
        if(typeof window.applySessionUser === 'function') setTimeout(() => window.applySessionUser(d.user, d.token), 450);
        setTimeout(() => document.getElementById('loginModal')?.classList.add('hidden'), 600);
      }catch(_err){ showAuthMsg('সার্ভারে সংযোগ করা যায়নি।', false); }
    });
  }

  const fpBtn = document.getElementById('forgotPassBtn');
  if(fpBtn){
    fpBtn.addEventListener('click', async () => {
      const email = document.getElementById('authLoginEmail')?.value || '';
      if(!email){ showAuthMsg('আগে ইমেইল ঠিকানা লিখুন।', false); return; }
      const r = await fetch('/api/v1/auth/forgot-password', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email }) });
      const d = await r.json();
      showAuthMsg(d.message || 'রিসেট লিংক পাঠানো হয়েছে।', true);
    });
  }

  // 3. 3-Step Onboarding persistence
  const obCard = document.getElementById('onboardingCard');
  if(localStorage.getItem('bm_onboard_dismissed') === '1' && obCard) obCard.classList.add('hidden');
  document.getElementById('dismissOnboardBtn')?.addEventListener('click', () => {
    localStorage.setItem('bm_onboard_dismissed', '1');
    obCard?.classList.add('hidden');
  });
  document.querySelectorAll('.onboard-step').forEach(cb => {
    const k = 'bm_ob_' + cb.getAttribute('data-step');
    cb.checked = localStorage.getItem(k) === '1';
    cb.addEventListener('change', () => localStorage.setItem(k, cb.checked ? '1' : '0'));
  });

  // 4. Shopkeeper CSV Sales Upload + Forecast
  const fileIn = document.getElementById('csvFileUpload');
  if(fileIn){
    fileIn.addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if(!f) return;
      document.getElementById('csvForecastInput').value = await f.text();
    });
  }
  document.getElementById('runCsvForecastBtn')?.addEventListener('click', async () => {
    const out = document.getElementById('csvForecastOutput');
    if(out) out.textContent = 'ফোরকাস্ট হিসাব হচ্ছে...';
    try{
      const r = await fetch('/api/v1/forecast/csv', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ csv: document.getElementById('csvForecastInput')?.value || '', rainyDays: 2, isFestivalWeek: false })
      });
      const d = await r.json();
      if(!r.ok){ out.textContent = '⚠️ ' + (d.error || 'CSV ত্রুটি'); return; }
      out.innerHTML = d.forecasts.map(fc => {
        const sum7 = fc.predictions.reduce((s, p) => s + p.weatherFestivalQty, 0);
        return `<div class="p-2 mt-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30"><b>${fc.sku}</b> · ৭ দিনের পূর্বাভাস: <b>${sum7} ইউনিট</b> · WAPE: ${fc.metrics.bizmindForecastWapePct}% (বেসলাইন ${fc.metrics.naiveBaselineWapePct}%) · নিরাপত্তা মজুত: ${fc.metrics.recommendedSafetyStock}</div>`;
      }).join('');
      if (typeof window.ingestRealCsvForShop === 'function') {
        window.ingestRealCsvForShop(document.getElementById('csvForecastInput')?.value || '', d);
      }
    }catch(_e){ if(out) out.textContent = '⚠️ সার্ভার সংযোগ প্রয়োজন।'; }
  });

  // 5. External DemandIQ API Key Generator & Tester
  let activeApiKey = 'bm_live_demo_demandiq_2026';
  document.getElementById('genApiKeyBtn')?.addEventListener('click', async () => {
    const box = document.getElementById('apiKeyOutput');
    try{
      const r = await fetch('/api/v1/developer/keys', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ label: 'Shop ERP Integration' }) });
      const d = await r.json();
      if(d.apiKey){ activeApiKey = d.apiKey; box.textContent = 'নতুন Key (সংরক্ষণ করুন): ' + d.apiKey; }
    }catch(_e){ box.textContent = 'Demo Key: ' + activeApiKey; }
  });
  document.getElementById('testExternalForecastBtn')?.addEventListener('click', async () => {
    const box = document.getElementById('apiKeyOutput');
    try{
      const r = await fetch('/api/v1/forecast', {
        method:'POST', headers:{'Content-Type':'application/json', 'x-api-key': activeApiKey},
        body: JSON.stringify({ sku: 'EGG-01', history: [12,14,15,17,18,21,22], horizonDays: 7, rainyDays: 2, isFestivalWeek: true })
      });
      const d = await r.json();
      const total = (d.predictions || []).reduce((s, p) => s + p.weatherFestivalQty, 0);
      box.textContent = `POST /api/v1/forecast -> 200 OK | SKU: ${d.sku} | 7d Total: ${total} | WAPE: ${d.metrics?.bizmindForecastWapePct}%`;
    }catch(_e){ box.textContent = 'API টেস্টের জন্য সার্ভার চালু থাকতে হবে।'; }
  });
})();
