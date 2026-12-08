/* ============================================================
   Holiday gift 2026
   Asset: holiday-gift.js
   Adds one free bag of Costa Rica to carts that qualify, removes it when they stop
   qualifying, and tells the page when the offer is live (class "hg-live" on <html>).

   Live means: inside the offer window AND the gift variant is available
   (stock above 0 with "Continue selling when out of stock" off).
   Config comes from <script id="hg-config"> (snippets/holiday-gift-config.liquid).

   Qualifies: not already claimed (signed-in), no subscription line, and one-time
   merchandise subtotal before discounts at or over the threshold. Gift cards do
   not count. Outside the window this script makes no network requests, except a
   one-time cart check per session in the week after the window, to clear a stale gift.
   ============================================================ */
(function () {
  'use strict';

  var cfgEl = document.getElementById('hg-config');
  if (!cfgEl || window.__hgLoaded) return;
  window.__hgLoaded = true;

  var cfg;
  try {
    cfg = JSON.parse(cfgEl.textContent);
  } catch (e) {
    return;
  }

  var root = document.documentElement;
  var base = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
  var startMs = Date.parse(cfg.start);
  var endMs = Date.parse(cfg.end);
  var nativeFetch = window.fetch.bind(window);

  var LIVE_KEY = 'hg-live';
  var REMOVED_KEY = 'hg-removed';
  var HAD_KEY = 'hg-had';
  var CLEAN_KEY = 'hg-clean';
  var LIVE_TTL = 120000;
  var CLEAN_GRACE = 7 * 24 * 60 * 60 * 1000;

  var memory = {};
  var busy = false;
  var again = false;
  var timer = null;

  function store(key, value) {
    memory[key] = value;
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  function load(key) {
    if (key in memory) return memory[key];
    try {
      return JSON.parse(sessionStorage.getItem(key));
    } catch (e) {
      return null;
    }
  }

  function money(cents) {
    var d = cents / 100;
    return '$' + (d % 1 === 0 ? d : d.toFixed(2));
  }

  function inWindow() {
    var now = Date.now();
    return now >= startMs && now <= endMs;
  }

  function setLive(live) {
    root.classList.toggle('hg-live', !!live);
  }

  function setRemoved(removed) {
    store(REMOVED_KEY, removed ? 1 : null);
    if (removed) root.setAttribute('data-hg-removed', '');
    else root.removeAttribute('data-hg-removed');
  }

  function jsonRequest(url, body) {
    return nativeFetch(base + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    });
  }

  async function checkLive() {
    if (!inWindow()) {
      store(LIVE_KEY, null);
      return false;
    }
    var cached = load(LIVE_KEY);
    if (cached && typeof cached.v === 'boolean' && Date.now() - cached.t < LIVE_TTL) return cached.v;
    try {
      var res = await nativeFetch(base + 'products/' + cfg.handle + '.js', {
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      if (!res.ok) return false;
      var product = await res.json();
      var ok = !!(
        product &&
        product.variants &&
        product.variants.some(function (v) {
          return v.id === cfg.variant_id && v.available;
        })
      );
      store(LIVE_KEY, { t: Date.now(), v: ok });
      return ok;
    } catch (e) {
      return false;
    }
  }

  async function getCart() {
    var res = await nativeFetch(base + 'cart.js', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) throw new Error('cart');
    return res.json();
  }

  function analyse(cart) {
    var out = { gift: null, subtotal: 0, hasSub: false };
    cart.items.forEach(function (item) {
      if (item.variant_id === cfg.variant_id) {
        out.gift = item;
      } else if (item.gift_card) {
        return;
      } else if (item.selling_plan_allocation) {
        out.hasSub = true;
      } else {
        out.subtotal += item.original_line_price;
      }
    });
    return out;
  }

  async function addGift() {
    var res = await jsonRequest('cart/add.js', {
      items: [{ id: cfg.variant_id, quantity: 1, properties: { _holiday_gift: '2026' } }]
    });
    if (!res.ok) {
      // Sold out or otherwise refused: treat the offer as over for this session.
      store(LIVE_KEY, { t: Date.now(), v: false });
      setLive(false);
      return false;
    }
    return true;
  }

  async function changeLine(key, quantity) {
    var res = await jsonRequest('cart/change.js', { id: key, quantity: quantity });
    return res.ok;
  }

  async function refreshUi() {
    var drawer = document.querySelector('cart-drawer');
    if (!drawer) {
      if (/\/cart\/?$/.test(window.location.pathname)) window.location.reload();
      return;
    }
    var res = await nativeFetch(window.location.pathname + '?sections=cart-drawer,cart-icon-bubble', { cache: 'no-store' });
    if (!res.ok) return;
    var data = await res.json();
    var parser = new DOMParser();

    var drawerDoc = parser.parseFromString(data['cart-drawer'], 'text/html');
    var inner = document.querySelector('#CartDrawer .drawer__inner');
    var fresh = drawerDoc.querySelector('.drawer__inner');
    if (inner && fresh) inner.innerHTML = fresh.innerHTML;
    var freshDrawer = drawerDoc.querySelector('cart-drawer');
    if (freshDrawer) drawer.classList.toggle('is-empty', freshDrawer.classList.contains('is-empty'));

    var bubble = document.getElementById('cart-icon-bubble');
    var bubbleDoc = parser.parseFromString(data['cart-icon-bubble'], 'text/html').querySelector('.shopify-section');
    if (bubble && bubbleDoc) bubble.innerHTML = bubbleDoc.innerHTML;
  }

  async function run() {
    var live = await checkLive();
    setLive(live);

    var cleanup =
      !live &&
      Date.now() >= startMs &&
      Date.now() <= endMs + CLEAN_GRACE &&
      !load(CLEAN_KEY);
    if (!live && !load(HAD_KEY) && !cleanup) return;
    if (!live) store(CLEAN_KEY, 1);

    var cart = await getCart();
    var a = analyse(cart);
    var eligible = live && !cfg.claimed && !a.hasSub && a.subtotal >= cfg.threshold;
    var changed = false;

    if (a.gift) {
      if (!eligible) {
        store(HAD_KEY, null);
        changed = await changeLine(a.gift.key, 0);
      } else if (a.gift.quantity !== 1) {
        store(HAD_KEY, 1);
        changed = await changeLine(a.gift.key, 1);
      } else {
        store(HAD_KEY, 1);
      }
    } else {
      // The gift was here last time and is gone now, with the cart still qualifying:
      // the customer took it out. Leave it out until they ask for it back.
      if (load(HAD_KEY)) {
        store(HAD_KEY, null);
        if (eligible) setRemoved(true);
      }
      if (eligible && !load(REMOVED_KEY)) {
        if (await addGift()) {
          store(HAD_KEY, 1);
          changed = true;
        }
      }
    }

    if (changed) await refreshUi();
  }

  async function sync() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      await run();
    } catch (e) {
      /* Never block the cart over the gift. */
    }
    busy = false;
    if (again) {
      again = false;
      schedule(300);
    }
  }

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(sync, delay == null ? 300 : delay);
  }

  // Cart changes made by the theme (drawer steppers, product pages, Appstle) all go
  // through fetch; watch for them and re-check once the theme has finished rendering.
  window.fetch = function (input, init) {
    var promise = nativeFetch(input, init);
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (/\/cart\/(add|change|update|clear)(\.js|\.json)?(\?|$)/.test(url)) {
      promise.then(
        function () {
          schedule(300);
        },
        function () {}
      );
    }
    return promise;
  };

  document.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('[data-hg-add]');
    if (!button) return;
    event.preventDefault();
    setRemoved(false);
    schedule(0);
  });

  window.addEventListener('pageshow', function (event) {
    if (event.persisted) schedule(100);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') schedule(500);
  });

  // The gift product page: no Add to cart, a one-line explanation instead.
  function markGiftPage() {
    var parts = window.location.pathname.replace(/\/+$/, '').split('/');
    if (parts[parts.length - 2] !== 'products' || parts[parts.length - 1] !== cfg.handle) return;
    root.setAttribute('data-hg-gift-page', '');
    if (!inWindow() || document.querySelector('.hg-pdp-note')) return;
    var anchor = document.getElementById('boxx-atc-btn') || document.querySelector('.product-form__submit');
    if (!anchor || !anchor.parentNode) return;
    var note = document.createElement('p');
    note.className = 'hg-pdp-note';
    note.textContent =
      'This bag is a holiday gift. Orders of ' + money(cfg.threshold) + ' or more get it added to the cart automatically.';
    anchor.parentNode.insertBefore(note, anchor);
  }

  setRemoved(!!load(REMOVED_KEY));
  markGiftPage();
  schedule(50);

  window.holidayGift = { sync: sync };
})();
