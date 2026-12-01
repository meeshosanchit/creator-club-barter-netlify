/* Meesho Creator Club · Barter Collab — front end. Plain JS, no build step. */
(() => {
  'use strict';

  /* ---------- small helpers ---------- */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = (n) => (n === '' || n == null || isNaN(Number(n))) ? '' : '₹' + Number(n).toLocaleString('en-IN');
  const isOff = (v) => ['NO', 'FALSE', 'N', '0', 'OFF'].includes(String(v ?? '').trim().toUpperCase());
  const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'there';
  const normPhone = (v) => String(v || '').replace(/\D/g, '').slice(-10);
  const IG_RE = /^https?:\/\/(www\.|m\.)?instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/[\w-]+/i;
  const localToday = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  const TONE = {
    'Verified': 'ok', 'Approved': 'ok', 'Paid': 'ok',
    'Pending verification': 'wait', 'Pending review': 'wait',
    'Changes needed': 'warn', 'Rejected': 'bad',
  };
  const chip = (s) => `<span class="chip chip-${TONE[s] || 'idle'}">${esc(s)}</span>`;

  /* ---------- state ---------- */
  const SESSION_KEY = 'mallCollabSession';
  const S = {
    settings: {}, guidelines: [],
    me: null, demo: false,
    session: readSession(),
  };
  function readSession() { try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || null; } catch { return null; } }
  function writeSession(s) { try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch { /* private mode */ } }
  const auth = () => ({ phone: S.session?.phone, pin: S.session?.pin });

  /* ---------- API ---------- */
  async function api(action, payload = {}) {
    if (S.demo) return Demo.handle(action, payload);
    const res = action === 'bootstrap'
      ? await fetch('/api/sheet?action=bootstrap')
      : await fetch('/api/sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
    if (res.status === 404) throw Object.assign(new Error('Backend not found'), { code: 'NOT_CONFIGURED' });
    if (res.status === 413) throw new Error('That screenshot is too large. Try a smaller one.');
    const data = await res.json().catch(() => ({ ok: false, error: 'The server sent an unexpected reply. Try again.' }));
    if (!data.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { code: data.code });
    return data;
  }

  /* ---------- chrome: header, nav, login, toast ---------- */
  function renderAccount() {
    $('#account').innerHTML = S.me
      ? `<a class="me-chip" href="#/me" aria-label="My collabs"><span class="avatar">${esc(firstName(S.me.creator.name).charAt(0).toUpperCase())}</span><span>${esc(firstName(S.me.creator.name))}</span></a>`
      : `<button class="btn btn-light sm" type="button" data-login>Log in</button>`;
  }

  let toastTimer;
  function toast(msg, kind = '') {
    const t = $('#toast');
    t.textContent = msg;
    t.className = `show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = ''; }, 3200);
  }

  function busy(btn, on, label) {
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }

  function openLogin() {
    const d = $('#login');
    const f = $('#login-form');
    f.reset();
    $('.form-error', f).textContent = '';
    if (S.demo) $('p', f).textContent = 'Demo mode: any 10-digit number works.';
    d.showModal();
    f.phone.focus();
  }

  function wireChrome() {
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-login]')) { e.preventDefault(); openLogin(); }
      if (e.target.closest('[data-close]')) $('#login').close();
    });
    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const err = $('.form-error', f);
      const phone = normPhone(f.phone.value);
      if (phone.length !== 10) { err.textContent = 'Enter your 10-digit mobile number.'; f.phone.focus(); return; }
      const btn = $('[type=submit]', f);
      busy(btn, true, 'Checking…');
      try {
        const session = { phone, pin: f.pin.value.trim() };
        const me = await api('login', session);
        S.session = session; S.me = me; writeSession(session);
        $('#login').close();
        renderAccount(); route();
        toast(`Welcome, ${firstName(me.creator.name)}`);
      } catch (x) {
        err.textContent = x.message;
      } finally {
        busy(btn, false);
      }
    });
    window.addEventListener('hashchange', route);
  }

  async function refreshMe(silent = false) {
    if (!S.session) { S.me = null; return; }
    try {
      S.me = await api('me', auth());
    } catch (x) {
      if (['BAD_PIN', 'NOT_INVITED', 'BAD_LOGIN'].includes(x.code)) { S.session = null; S.me = null; writeSession(null); }
      if (!silent) toast(x.message, 'error');
    }
    renderAccount();
  }

  /* ---------- routing ---------- */
  const VIEWS = { home: viewHome, order: viewOrder, content: viewContent, me: viewMe, guide: viewGuide };
  function route() {
    const [name, qs] = location.hash.replace(/^#\/?/, '').split('?');
    const key = VIEWS[name] ? name : 'home';
    $$('[data-nav]').forEach((a) => (a.dataset.nav === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    const el = $('#view');
    VIEWS[key](el, new URLSearchParams(qs || ''));
    window.scrollTo(0, 0);
  }

  /* ---------- shared bits ---------- */
  function panel(title, bodyHtml, actions = '', tone = '') {
    return `<section class="panel status ${tone ? 'status-' + tone : ''}">
      <h2>${esc(title)}</h2><p>${bodyHtml}</p>
      ${actions ? `<div class="actions">${actions}</div>` : ''}
    </section>`;
  }
  function gate(el, title, body) {
    el.innerHTML = panel(title, esc(body), '<button class="btn btn-primary" type="button" data-login>Log in</button>');
  }
  function programLeft() {
    const cap = Number(S.settings.max_total_orders_per_creator);
    if (!cap || !S.me) return Infinity;
    return Math.max(0, cap - (S.me.stats.liveOrders || 0));
  }
  const deadline = () => S.settings.content_deadline_days || 7;
  const refundCap = () => Number(S.settings.max_refund_per_creator) || 0;
  function refundLeft() {
    const cap = refundCap();
    if (!cap) return Infinity;
    if (!S.me) return cap;
    return Math.max(0, cap - (S.me.stats.refundCommitted || 0));
  }
  // The first guideline section is the short "to get your refund" list shown on Home.
  function refundGuidelines() {
    const first = S.guidelines[0]?.section;
    return S.guidelines.filter((g) => g.section === first).map((g) => g.text);
  }
  const orderLabel = (o) => o.productName || `Order ${o.orderId}`;

  /* ---------- view: home ---------- */
  function viewHome(el) {
    const link = S.settings.barter_products_link;
    const rules = refundGuidelines();
    el.innerHTML = `
      <img class="hero-banner" src="assets/mall-banner.jpg" alt="" onerror="this.remove()">
      <section class="hero">
        <div class="hero-copy">
          <p class="hero-kicker">Meesho Creator Club barter collab</p>
          <h1>Order from selected Mall products. Post a reel. Get your money back.</h1>
          <p>Pick any product from the barter list in the Meesho app and post a reel about it. Once your reel is approved, we refund what you paid.</p>
          <div class="hero-actions">
            ${link ? `<a class="btn btn-white" href="${esc(link)}" target="_blank" rel="noopener">See barter products</a>` : ''}
            <span class="hero-note">Opens the Meesho app. 1 order per product${refundCap() ? `, refunds up to ${inr(refundCap())} per creator` : ''}.</span>
          </div>
        </div>
        <ol class="rail" aria-label="How it works">
          <li><b>Order</b><span>from the barter list in the Meesho app</span></li>
          <li><b>Add order details</b><span>here, on the day you order</span></li>
          <li><b>Post a reel</b><span>within ${esc(deadline())} days of delivery</span></li>
          <li><b>Get refunded</b><span>once your reel is approved</span></li>
        </ol>
      </section>

      <section class="callout">
        <div>
          <h2>Placed an order?</h2>
          <p>Add your order details right away in the Add order details tab, so we can verify it before you post.</p>
        </div>
        <a class="btn btn-primary" href="#/order">Add order details</a>
      </section>

      ${rules.length ? `
      <section class="easy">
        <h2 class="section-title">${rules.length <= 7 ? rules.length + ' easy' : 'Easy'} guidelines to get your refund</h2>
        <ol class="easy-list">${rules.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
        <p class="easy-more"><a href="#/guide">How refunds work</a></p>
      </section>` : ''}`;
  }

  /* ---------- view: add order details ---------- */
  function viewOrder(el) {
    if (!S.me) return gate(el, 'Log in to add order details', 'Orders are matched to you by your registered mobile number.');
    if (isOff(S.settings.submissions_open)) {
      el.innerHTML = panel('New orders are paused', 'The team has paused new orders for now. Orders you already added and their reels are still being reviewed.',
        '<a class="btn btn-primary" href="#/me">See my collabs</a>');
      return;
    }
    const left = programLeft();
    if (left === 0) {
      el.innerHTML = panel('You’ve used all your orders',
        `This collab allows ${esc(S.settings.max_total_orders_per_creator)} orders per creator.`,
        '<a class="btn btn-primary" href="#/me">See my collabs</a>');
      return;
    }
    el.innerHTML = `
      <div class="page-head"><h1>Add order details</h1><p>Add these on the day you place your order. We verify every order before you post.</p></div>
      <p class="rule-note"><b>1 order per product.</b> ${refundCap()
        ? `We refund up to ${inr(refundCap())} per creator across all your orders.`
        : 'You can order different products from the barter list, but each product only once.'}</p>
      <form id="order-form" class="panel form" novalidate>
        <label class="field">
          <span>Meesho order ID</span>
          <input name="orderId" required autocomplete="off" autocapitalize="off" spellcheck="false">
          <small>In the Meesho app, go to My Orders and open this order. The ID is near the top.</small>
        </label>
        <label class="field">
          <span>Order date</span>
          <input name="orderDate" type="date" value="${localToday()}" max="${localToday()}" required>
        </label>
        <label class="field">
          <span>Amount you paid (₹)</span>
          <input name="amountPaid" type="number" inputmode="decimal" min="1" step="1" required>
        </label>
        <div class="field">
          <span>Order screenshot</span>
          <label class="drop">
            <input class="sr-only" type="file" name="shot" accept="image/*">
            <span class="drop-empty"><b>Upload screenshot</b><small>The order details page, showing the order ID and amount</small></span>
            <img id="shot-preview" alt="Your order screenshot" hidden>
          </label>
        </div>
        <p class="form-error" id="order-error" role="alert"></p>
        <button class="btn btn-primary" type="submit">Submit order details</button>
      </form>`;

    const f = $('#order-form', el);
    const err = $('#order-error', el);
    let shot = null;

    f.shot.addEventListener('change', async () => {
      const file = f.shot.files[0];
      if (!file) return;
      if (!/^image\//.test(file.type)) { err.textContent = 'Upload an image, like a JPG or PNG screenshot.'; return; }
      try {
        shot = await compressImage(file);
        const img = $('#shot-preview', el);
        img.src = shot.preview; img.hidden = false;
        $('.drop', el).classList.add('has-file');
        err.textContent = '';
      } catch {
        shot = null;
        err.textContent = 'That image couldn’t be read. Try another screenshot.';
      }
    });

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const v = {
        orderId: f.orderId.value.replace(/\s+/g, ''),
        orderDate: f.orderDate.value,
        amountPaid: f.amountPaid.value,
      };
      const problem =
        v.orderId.length < 5 ? 'Enter the order ID from the Meesho app.' :
        !v.orderDate ? 'Add the date you placed the order.' :
        !(Number(v.amountPaid) > 0) ? 'Enter the amount you paid.' :
        !shot ? 'Upload a screenshot of the order.' : '';
      if (problem) { err.textContent = problem; return; }

      const btn = $('[type=submit]', f);
      busy(btn, true, 'Submitting…');
      try {
        const r = await api('submitOrder', { ...auth(), ...v, screenshot: { name: shot.name, mimeType: shot.mimeType, data: shot.data } });
        await refreshMe(true);
        el.innerHTML = panel('Order details submitted',
          `Your reference is <b>${esc(r.submissionId)}</b>. We’ll verify the order in a day or two. When the product arrives, post your reel within ${esc(deadline())} days and add the link under Add reel.`,
          '<a class="btn btn-primary" href="#/me">Track this order</a><a class="btn btn-ghost" href="#/order">Add another order</a>', 'ok');
        window.scrollTo(0, 0);
      } catch (x) {
        err.textContent = x.message;
        busy(btn, false);
      }
    });
  }

  function compressImage(file, maxDim = 1600, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const dataUrl = c.toDataURL('image/jpeg', quality);
        resolve({ name: file.name.replace(/\.\w+$/, '') + '.jpg', mimeType: 'image/jpeg', data: dataUrl.split(',')[1], preview: dataUrl });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
      img.src = url;
    });
  }

  /* ---------- view: add reel ---------- */
  function viewContent(el, params) {
    if (!S.me) return gate(el, 'Log in to add your reel', 'We match the reel to the order you added under your mobile number.');
    const orders = S.me.orders;
    const open = (o) => o.orderStatus !== 'Rejected' && o.contentStatus !== 'Approved';
    if (!orders.length) {
      el.innerHTML = panel('Add your order details first', 'Order a product from the barter list and add the order details here. Once it arrives, come back to add your reel.',
        '<a class="btn btn-primary" href="#/order">Add order details</a>');
      return;
    }
    if (!orders.some(open)) {
      el.innerHTML = panel('No orders are waiting for a reel', 'Every order you added already has an approved reel, or wasn’t accepted.',
        '<a class="btn btn-primary" href="#/me">See my collabs</a>');
      return;
    }
    const pre = params.get('sid');
    const selected = orders.find((o) => open(o) && o.submissionId === pre) || orders.find(open);
    const optionText = (o) => [
      o.orderId,
      o.productName ? `, ${o.productName}` : '',
      o.orderStatus === 'Rejected' ? ' (order not accepted)' : o.contentStatus === 'Approved' ? ' (reel approved)' : '',
    ].join('');

    el.innerHTML = `
      <div class="page-head"><h1>Add your reel</h1><p>Add the link once the reel is live. Keep your account public so we can review it.</p></div>
      <form id="reel-form" class="panel form" novalidate>
        <label class="field">
          <span>Order ID</span>
          <select name="sid">
            ${orders.map((o) => `<option value="${esc(o.submissionId)}"${o === selected ? ' selected' : ''}${open(o) ? '' : ' disabled'}>${esc(optionText(o))}</option>`).join('')}
          </select>
          <small>All the orders you’ve added are listed here.</small>
        </label>
        <div id="order-state"></div>
        <label class="field">
          <span>Instagram reel link</span>
          <input name="link" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://www.instagram.com/reel/...">
          <small id="link-hint">On the reel, tap Share, then Copy link.</small>
        </label>
        <label class="field">
          <span>Anything we should know? <em>optional</em></span>
          <textarea name="note" rows="3" maxlength="500"></textarea>
        </label>
        <label class="check"><input type="checkbox" name="confirm"><span>My reel follows the <a href="#/guide">guidelines</a>.</span></label>
        <p class="form-error" id="reel-error" role="alert"></p>
        <button class="btn btn-primary" type="submit">Submit reel</button>
      </form>`;

    const f = $('#reel-form', el);
    const err = $('#reel-error', el);
    const hint = $('#link-hint', el);

    const showState = () => {
      const o = orders.find((x) => x.submissionId === f.sid.value);
      if (!o) { $('#order-state', el).innerHTML = ''; return; }
      $('#order-state', el).innerHTML = `<div class="order-state">
        <span>Order ${chip(o.orderStatus)}</span>
        <span>Reel ${chip(o.contentStatus)}</span>
        ${o.contentStatus === 'Changes needed' ? `<p class="pick-note">Changes asked: ${esc(o.contentRemarks || 'see the guidelines')}</p>` : ''}
        ${o.contentLink ? `<p>Current link: <a href="${esc(o.contentLink)}" target="_blank" rel="noopener">open reel</a>. A new link replaces it.</p>` : ''}
      </div>`;
    };
    f.sid.addEventListener('change', showState);
    showState();

    f.link.addEventListener('input', () => {
      const v = f.link.value.trim();
      const good = IG_RE.test(v);
      f.link.setAttribute('aria-invalid', String(Boolean(v) && !good));
      hint.className = !v ? '' : good ? 'hint-ok' : 'hint-bad';
      hint.textContent = !v ? 'On the reel, tap Share, then Copy link.' : good ? 'Instagram link found.' : 'This should be an Instagram reel link, like instagram.com/reel/…';
    });

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const sid = f.sid.value;
      const link = f.link.value.trim();
      const problem = !sid ? 'Choose the order ID this reel is for.' :
        !IG_RE.test(link) ? 'Paste your Instagram reel link.' :
        !f.confirm.checked ? 'Tick the confirmation to continue.' : '';
      if (problem) { err.textContent = problem; return; }
      const btn = $('[type=submit]', f);
      busy(btn, true, 'Submitting…');
      try {
        await api('submitContent', { ...auth(), submissionId: sid, contentLink: link, note: f.note.value.trim() });
        await refreshMe(true);
        el.innerHTML = panel('Reel submitted',
          `We’ll review it against the guidelines. You’ll see the result under My collabs, and your refund is processed within ${esc(S.settings.refund_timeline_days || 7)} working days of approval.`,
          '<a class="btn btn-primary" href="#/me">See my collabs</a>', 'ok');
        window.scrollTo(0, 0);
      } catch (x) {
        err.textContent = x.message;
        busy(btn, false);
      }
    });
  }

  /* ---------- view: my collabs ---------- */
  function viewMe(el) {
    if (!S.me) return gate(el, 'Log in to see your collabs', 'Track your orders, reels and refunds in one place.');
    const { creator, stats, orders } = S.me;
    const stat = (n, label, sub, cls = '') => `<div class="stat ${cls}"><b>${n}</b><span>${label}</span><small>${sub || ''}</small></div>`;
    el.innerHTML = `
      <div class="page-head row">
        <div><h1>Hi, ${esc(firstName(creator.name))}</h1>${creator.handle ? `<p>@${esc(creator.handle)}</p>` : ''}</div>
        <div class="head-actions">
          <button class="btn btn-ghost sm" type="button" id="refresh">Refresh</button>
          <button class="btn btn-text sm" type="button" id="logout">Log out</button>
        </div>
      </div>
      <section class="stats" aria-label="Your numbers">
        ${stat(stats.ordersSubmitted, 'Orders submitted', stats.ordersSubmitted ? `${stats.ordersVerified} verified` : '')}
        ${stat(stats.contentSubmitted, 'Reels submitted', stats.contentSubmitted ? `${stats.contentApproved} approved` : '')}
        ${stat(stats.refundsApproved, 'Refunds approved', stats.amountPending ? `${inr(stats.amountPending)} on the way` : '')}
        ${stat(stats.refundsReceived, 'Refunds received', stats.amountReceived ? `${inr(stats.amountReceived)} credited` : '', 'money')}
      </section>
      ${refundCap() ? `<p class="notice">${inr(refundLeft())} of your ${inr(refundCap())} refund limit is left for new orders.</p>` : ''}
      <h2 class="section-title">Your orders</h2>
      ${orders.length
        ? `<div class="collabs">${orders.map(collabCard).join('')}</div>`
        : '<p class="empty">No orders yet. <a href="#/home">See the barter products</a> to start.</p>'}`;

    $('#refresh', el).addEventListener('click', async (e) => {
      busy(e.currentTarget, true, 'Refreshing…');
      await refreshMe();
      route();
    });
    $('#logout', el).addEventListener('click', () => {
      S.session = null; S.me = null; writeSession(null);
      renderAccount();
      location.hash = '#/home';
      toast('Logged out');
    });
  }

  function collabCard(o) {
    const refundNote = o.refundStatus === 'Paid'
      ? [o.refundAmount || o.amountPaid ? inr(o.refundAmount || o.amountPaid) : '', o.refundPaidOn ? `on ${o.refundPaidOn}` : ''].filter(Boolean).join(' ')
      : o.refundStatus === 'Not eligible yet' ? 'After reel approval' : '';
    const steps = [
      ['Order', o.orderStatus, o.orderRemarks],
      ['Reel', o.contentStatus, o.contentRemarks],
      ['Refund', o.refundStatus, refundNote],
    ];
    const canAddReel = o.orderStatus !== 'Rejected' && o.contentStatus !== 'Approved';
    return `<article class="collab">
      <header>
        <div><h3>${esc(orderLabel(o))}</h3><p>${o.productName ? `Order ${esc(o.orderId)}, added` : 'Added'} ${esc(o.submittedAt)}</p></div>
        <span class="ref" title="Your reference">${esc(o.submissionId)}</span>
      </header>
      <ol class="track">
        ${steps.map(([label, status, note]) => `<li class="t-${TONE[status] || 'idle'}"><span class="t-label">${label}</span>${chip(status)}${note ? `<small>${esc(note)}</small>` : ''}</li>`).join('')}
      </ol>
      <footer>
        ${o.amountPaid !== '' ? `<span>Paid ${inr(o.amountPaid)}</span>` : ''}
        ${o.contentLink ? `<a href="${esc(o.contentLink)}" target="_blank" rel="noopener">Open reel</a>` : ''}
        ${canAddReel ? `<a class="btn btn-primary sm" href="#/content?sid=${encodeURIComponent(o.submissionId)}">${o.contentLink ? 'Change reel link' : 'Add reel'}</a>` : ''}
      </footer>
    </article>`;
  }

  /* ---------- view: guidelines ---------- */
  function viewGuide(el) {
    const s = S.settings;
    const groups = {};
    S.guidelines.forEach((g) => { (groups[g.section] = groups[g.section] || []).push(g.text); });
    const cap = Number(s.max_total_orders_per_creator);
    const wa = normPhone(s.support_whatsapp);
    const fact = (label, value, sub) => `<div class="fact"><span>${label}</span><b>${value}</b><small>${sub}</small></div>`;
    el.innerHTML = `
      <div class="page-head"><h1>How the collab works</h1><p>Only reels that follow these guidelines are approved, and only approved reels are refunded.</p></div>
      <section class="facts" aria-label="Key numbers">
        ${fact('Orders per product', '1', 'Each product only once')}
        ${refundCap() ? fact('Refund limit', inr(refundCap()), 'Per creator, across all orders') : ''}
        ${cap ? fact('Orders in total', esc(cap), 'Across the whole collab') : ''}
        ${fact('Post your reel within', `${esc(deadline())} days`, 'Of the product arriving')}
        ${fact('Refund within', `${esc(s.refund_timeline_days || 7)} working days`, 'Of your reel being approved')}
      </section>
      <h2 class="section-title">Step by step</h2>
      <ol class="steps-list">
        <li><span><b>Order from the barter list.</b> Tap See barter products on Home and order in the Meesho app with your own account. Pay as usual.</span></li>
        <li><span><b>Add your order details.</b> On the day you order, enter the order ID and amount, and upload a screenshot of the order page.</span></li>
        <li><span><b>Post your reel after delivery.</b> Follow the guidelines below, then add the reel link under Add reel.</span></li>
        <li><span><b>Get your refund.</b> When the reel is approved, we refund the amount you paid.</span></li>
      </ol>
      ${Object.entries(groups).map(([sec, items]) => `
        <section class="rules${/^(don|avoid|never|not)/i.test(sec) ? ' rules-no' : ''}">
          <h2 class="section-title">${esc(sec)}</h2>
          <ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        </section>`).join('')}
      ${wa.length === 10 || s.support_email ? `
        <h2 class="section-title">Questions?</h2>
        <div class="support">
          ${wa.length === 10 ? `<a class="btn btn-primary" href="https://wa.me/91${wa}" target="_blank" rel="noopener">Message us on WhatsApp</a>` : ''}
          ${s.support_email ? `<a class="btn btn-ghost" href="mailto:${esc(s.support_email)}">Email ${esc(s.support_email)}</a>` : ''}
        </div>` : ''}`;
  }

  /* ---------- demo backend (used until the Google Sheet is connected) ---------- */
  const Demo = (() => {
    const pause = () => new Promise((r) => setTimeout(r, 350));
    const fail = (code, msg) => Object.assign(new Error(msg), { code });
    const db = {
      settings: {
        program_name: 'Meesho Creator Club Barter Collab', submissions_open: 'Yes',
        content_deadline_days: '7', refund_timeline_days: '7', support_whatsapp: '', support_email: '',
        max_refund_per_creator: '800', barter_products_link: 'https://www.meesho.com/',
      },
      guidelines: [
        'The product should be clearly visible.',
        'Create your reel within 7 days of the product being delivered.',
        'Your content should be original and not made with AI.',
        'Talk about at least 1 key feature or benefit of the product.',
        'Show only this product in the reel.',
      ].map((text) => ({ section: 'Guidelines to get your refund', text })),
      orders: null,
      creator: null,
    };

    function seed(phone) {
      db.creator = { phone, name: 'Demo Creator', handle: 'demo.creator', segment: '' };
      db.orders = [
        { submissionId: 'MC261124-K3PX', submittedAt: '24 Nov 2026', productName: 'Matte lipstick combo, pack of 4', orderId: '118822334455_1', orderDate: '24 Nov 2026', amountPaid: 199, orderStatus: 'Verified', orderRemarks: '', contentLink: 'https://www.instagram.com/reel/DEMO2/', contentStatus: 'Changes needed', contentRemarks: 'Show only the lipstick, not other products', refundStatus: 'Not eligible yet', refundAmount: '', refundPaidOn: '' },
        { submissionId: 'MC261116-9QA2', submittedAt: '16 Nov 2026', productName: 'Cotton kurta set', orderId: '117711223344_1', orderDate: '16 Nov 2026', amountPaid: 299, orderStatus: 'Verified', orderRemarks: '', contentLink: 'https://www.instagram.com/reel/DEMO1/', contentStatus: 'Approved', contentRemarks: '', refundStatus: 'Paid', refundAmount: 299, refundPaidOn: '27 Nov 2026' },
      ];
    }

    function snapshot() {
      const o = db.orders;
      const live = o.filter((x) => x.orderStatus !== 'Rejected');
      const val = (x) => Number(x.refundAmount || x.amountPaid) || 0;
      return {
        ok: true, creator: db.creator, orders: o,
        stats: {
          ordersSubmitted: o.length,
          ordersVerified: o.filter((x) => x.orderStatus === 'Verified').length,
          contentSubmitted: o.filter((x) => x.contentLink).length,
          contentApproved: o.filter((x) => x.contentStatus === 'Approved').length,
          refundsApproved: o.filter((x) => ['Approved', 'Paid'].includes(x.refundStatus)).length,
          refundsReceived: o.filter((x) => x.refundStatus === 'Paid').length,
          amountReceived: o.filter((x) => x.refundStatus === 'Paid').reduce((a, x) => a + val(x), 0),
          amountPending: o.filter((x) => x.refundStatus === 'Approved').reduce((a, x) => a + val(x), 0),
          liveOrders: live.length,
          refundCommitted: live.reduce((a, x) => a + val(x), 0),
        },
      };
    }

    async function handle(action, p) {
      await pause();
      if (action === 'bootstrap') return { ok: true, settings: db.settings, guidelines: db.guidelines };
      const phone = normPhone(p.phone);
      if (phone.length !== 10) throw fail('BAD_LOGIN', 'Enter your 10-digit mobile number.');
      if (!db.orders || db.creator.phone !== phone) seed(phone);
      if (action === 'login' || action === 'me') return snapshot();
      if (action === 'submitOrder') {
        if (db.orders.some((x) => x.orderId === p.orderId)) throw fail('DUPLICATE', 'This order ID has already been added.');
        const id = 'MC' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
        const today = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        db.orders.unshift({ submissionId: id, submittedAt: today, productName: '', orderId: p.orderId, orderDate: p.orderDate, amountPaid: Number(p.amountPaid), orderStatus: 'Pending verification', orderRemarks: '', contentLink: '', contentStatus: 'Not submitted', contentRemarks: '', refundStatus: 'Not eligible yet', refundAmount: '', refundPaidOn: '' });
        return { ok: true, submissionId: id };
      }
      if (action === 'submitContent') {
        const o = db.orders.find((x) => x.submissionId === p.submissionId);
        if (!o) throw fail('NOT_FOUND', 'We couldn’t find that order on your account.');
        Object.assign(o, { contentLink: p.contentLink, contentStatus: 'Pending review' });
        return { ok: true, submissionId: o.submissionId };
      }
      throw fail('BAD_ACTION', 'Unknown action');
    }
    return { handle };
  })();

  /* ---------- boot ---------- */
  async function boot() {
    wireChrome();
    renderAccount();
    $('#view').innerHTML = '<p class="loading">Loading…</p>';
    if (window.MALL_PREVIEW) {
      S.demo = true;
      $('#demo-banner').hidden = false;
      $('#demo-banner').textContent = 'Preview with sample data. Log in with any 10-digit number. Nothing is saved.';
    }
    try {
      Object.assign(S, pickBoot(await api('bootstrap')));
    } catch (x) {
      if (x.code === 'NOT_CONFIGURED' || location.protocol === 'file:') {
        S.demo = true;
        $('#demo-banner').hidden = false;
        Object.assign(S, pickBoot(await Demo.handle('bootstrap')));
      } else {
        $('#view').innerHTML = panel('Couldn’t load the page', esc(x.message),
          '<button class="btn btn-primary" type="button" onclick="location.reload()">Try again</button>', 'bad');
        return;
      }
    }
    if (S.settings.program_name) document.title = S.settings.program_name;
    if (S.session) await refreshMe(true);
    route();
  }
  function pickBoot(b) {
    return { settings: b.settings || {}, guidelines: b.guidelines || [] };
  }

  boot();
})();
