/* EXTERNAL: перед оплатой тарифа спрашивает, чем платить: Telegram Stars или FunPay.
   Подключение: <script src="pay-choice.js"></script> перед </body> в index.html */
(function () {
  "use strict";
  var BOT = "https://t.me/externalshops_bot";

  /* ===== НОВЫЕ ЛОТЫ FUNPAY: вставь ссылки между кавычками =====
     Пустые кавычки = кнопка работает как раньше (по старой ссылке сайта). */
  var FUNPAY = {
    "30": "",       /* 30 дней */
    "60": "https://funpay.com/lots/offer?id=85283502",       /* 60 дней */
    "120": "https://funpay.com/lots/offer?id=85283754",      /* 120 дней */
    "0": "https://funpay.com/lots/offer?id=85283948",        /* навсегда */
    "topup": ""     /* пополнение баланса сайта */
  };
  var PLANS = {
    "99": { name: "30 дней", stars: 100, start: "30" },
    "179": { name: "60 дней", stars: 180, start: "60" },
    "299": { name: "120 дней", stars: 300, start: "120" },
    "499": { name: "Навсегда", stars: 500, start: "0" }
  };
  var passThrough = false;

  var css = [
    ".xp-back{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.75);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);animation:xpFade .2s ease}",
    ".xp-box{width:100%;max-width:420px;max-height:100%;overflow:auto;box-sizing:border-box;padding:30px 24px 18px;border-radius:30px;border:1px solid var(--line,rgba(255,255,255,.11));background:radial-gradient(90% 55% at 50% 0,rgba(255,255,255,.11),transparent 70%),#080808;color:#f4f4f4;font-family:var(--body,sans-serif);text-align:center;box-shadow:0 30px 80px rgba(0,0,0,.6);animation:xpUp .3s cubic-bezier(.2,.8,.2,1)}",
    ".xp-box h3{margin:0;font-family:var(--display,sans-serif);font-weight:600;font-size:23px;letter-spacing:-.02em}",
    ".xp-box p{margin:8px 0 22px;color:var(--muted,#8c8c8c);font-size:14px}",
    ".xp-opt{display:flex;align-items:center;gap:14px;width:100%;box-sizing:border-box;margin:0 0 10px;padding:16px;border-radius:20px;border:1px solid var(--line,rgba(255,255,255,.11));background:rgba(255,255,255,.045);color:#f4f4f4;font-family:inherit;text-align:left;text-decoration:none;cursor:pointer;transition:transform .2s,border-color .2s}",
    ".xp-opt:hover{transform:translateY(-2px);border-color:rgba(255,255,255,.4)}",
    ".xp-opt.xp-main{background:#fff;color:#000;border-color:#fff}",
    ".xp-ico{flex:none;width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;background:rgba(255,255,255,.1)}",
    ".xp-main .xp-ico{background:#000;color:#fff}",
    ".xp-txt{flex:1;min-width:0}.xp-txt b{display:block;font-size:16px}.xp-txt small{display:block;font-size:13px;opacity:.6}",
    ".xp-arr{font-size:20px;opacity:.5}",
    ".xp-close{width:100%;margin-top:4px;padding:12px;border:0;background:none;color:var(--muted,#8c8c8c);font-family:inherit;font-size:14px;cursor:pointer}",
    "@keyframes xpFade{from{opacity:0}}@keyframes xpUp{from{opacity:0;transform:translateY(24px) scale(.97)}}"
  ].join("");
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  /* Определяет тариф по цене в карточке, где стоит кнопка. */
  function planOf(el) {
    var node = el;
    for (var i = 0; node && i < 6; i++, node = node.parentElement) {
      var found = {}, re = /(\d+)\s*₽/g, m;
      while ((m = re.exec(node.textContent))) if (PLANS[m[1]]) found[m[1]] = true;
      var keys = Object.keys(found);
      if (keys.length === 1) return PLANS[keys[0]];
      if (keys.length > 1) break;
    }
    return null;
  }

  function add(parent, tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    e.textContent = text;
    parent.appendChild(e);
    return e;
  }

  function open(button, plan) {
    var back = document.createElement("div");
    back.className = "xp-back";
    var box = add(back, "div", "xp-box", "");
    box.setAttribute("role", "dialog");
    add(box, "h3", "", "Как оплатить?");
    add(box, "p", "", plan ? "Тариф: " + plan.name : "Выберите способ оплаты");

    function close() {
      back.remove();
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) { if (e.key === "Escape") close(); }

    function option(tag, cls, icon, title, note) {
      var el = add(box, tag, cls, "");
      add(el, "span", "xp-ico", icon);
      var t = add(el, "span", "xp-txt", "");
      add(t, "b", "", title);
      add(t, "small", "", note);
      add(el, "span", "xp-arr", "›");
      return el;
    }

    var tg = option("a", "xp-opt xp-main", "★", "Telegram Stars", (plan ? plan.stars + " звёзд · " : "") + "ключ в боте");
    tg.href = BOT + (plan ? "?start=" + plan.start : "");
    tg.target = "_blank";
    tg.rel = "noopener";
    tg.addEventListener("click", function () { setTimeout(close, 100); });

    var fp = option("button", "xp-opt", "₽", "FunPay", "Ключ придёт в чате");
    fp.type = "button";
    fp.addEventListener("click", function () {
      close();
      var link = plan && FUNPAY[plan.start];
      if (link) { window.location.href = link; return; }
      passThrough = true;      /* повторяем обычное нажатие: всё работает как раньше */
      button.click();
      passThrough = false;
    });

    add(box, "button", "xp-close", "Отмена").addEventListener("click", close);
    back.addEventListener("click", function (e) { if (e.target === back) close(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(back);
  }

  /* Перехват на самом раннем этапе, чтобы кнопка не успела увести на FunPay. */
  window.addEventListener("click", function (e) {
    if (passThrough || !e.target.closest) return;
    var button = e.target.closest("a, button, [role=button], input[type=button], input[type=submit], [onclick]");
    if (!button || button.closest(".xp-back")) return;
    var text = (button.textContent || button.value || "").trim();

    if (FUNPAY.topup && /^пополнить через funpay/i.test(text)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.location.href = FUNPAY.topup;
      return;
    }
    if (!/^купить/i.test(text) || button.getAttribute("href") === "#pricing") return;
    var plan = planOf(button);
    if (!plan) return;               /* не тариф (например, меню сайта) */
    e.preventDefault();
    e.stopImmediatePropagation();
    open(button, plan);
  }, true);

  /* Подписи: ключ теперь можно получить и в боте. */
  function relabel() {
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
    while ((n = walker.nextNode())) {
      n.nodeValue = n.nodeValue
        .replace("Ключ придёт в чате FunPay после оплаты.", "Ключ придёт в боте Telegram или в чате FunPay после оплаты.")
        .replace("Введите ключ из чата FunPay", "Введите ключ из бота или чата FunPay");
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", relabel);
  else relabel();
})();
