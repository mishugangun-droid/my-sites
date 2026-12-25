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

  var css = ".xp-back{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;" +
    "background:rgba(0,0,0,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}" +
    ".xp-box{width:100%;max-width:380px;box-sizing:border-box;padding:22px;border-radius:20px;background:#111216;" +
    "border:1px solid rgba(255,255,255,.12);color:#f2f3f7;font-family:inherit;text-align:center}" +
    ".xp-box h3{margin:0 0 4px;font-size:20px}.xp-box p{margin:0 0 16px;color:#8e93a0;font-size:14px}" +
    ".xp-btn{display:block;width:100%;box-sizing:border-box;margin:0 0 10px;padding:14px;border-radius:14px;cursor:pointer;" +
    "font:600 16px/1.2 inherit;border:1px solid rgba(255,255,255,.16);background:#1b1d23;color:#f2f3f7;text-decoration:none}" +
    ".xp-btn.xp-main{background:#fff;color:#101014;border-color:#fff}.xp-btn.xp-close{background:transparent;border:0;color:#8e93a0;margin:0}";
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

    var tg = add(box, "a", "xp-btn xp-main", "Telegram Stars" + (plan ? " · " + plan.stars + " ⭐" : ""));
    tg.href = BOT + (plan ? "?start=" + plan.start : "");
    tg.target = "_blank";
    tg.rel = "noopener";
    tg.addEventListener("click", function () { setTimeout(close, 100); });

    var fp = add(box, "button", "xp-btn", "FunPay");
    fp.type = "button";
    fp.addEventListener("click", function () {
      close();
      var link = plan && FUNPAY[plan.start];
      if (link) { window.location.href = link; return; }
      passThrough = true;      /* повторяем обычное нажатие: всё работает как раньше */
      button.click();
      passThrough = false;
    });

    add(box, "p", "", "Промокод партнёра действует только на FunPay").style.margin = "4px 0 8px";
    add(box, "button", "xp-btn xp-close", "Отмена").addEventListener("click", close);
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
