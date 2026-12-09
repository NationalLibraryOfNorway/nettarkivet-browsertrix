class SchibstedConsentBehavior {
  static id = "SchibstedConsentBehavior";

  static isMatch() {
    return true;
  }

  static init() {
    return { state: { consentClicked: false, scrolls: 0 } };
  }

  static runInIframe = true;
  static runInIframes = true;

  async *run(ctx) {
    var sleep = function (ms) {
      var fn = (ctx.Lib && ctx.Lib.sleep) || ctx.sleep;
      return typeof fn === "function"
        ? fn(ms)
        : new Promise(function (r) { setTimeout(r, ms); });
    };

    var ACCEPT_TEXTS = ["godta alle", "aksepter alle", "tillat alle", "accept all", "godta og lukk", "jeg godtar"];

    var findAcceptButton = function () {
      // Sourcepoint: "accept all" has choice type 11
      var sp = document.querySelector("button.sp_choice_type_11, a.sp_choice_type_11");
      if (sp) return sp;

      var candidates = document.querySelectorAll("button, a, [role='button']");
      for (var i = 0; i < candidates.length; i++) {
        var text = (candidates[i].innerText || candidates[i].textContent || "")
          .trim().toLowerCase();
        if (ACCEPT_TEXTS.indexOf(text) !== -1) return candidates[i];
      }
      return null;
    };

    var hasCmpIframe = function () {
      var iframes = document.querySelectorAll("iframe");
      for (var i = 0; i < iframes.length; i++) {
        var f = iframes[i];
        if ((f.src || "").includes("cmp") || (f.id || "").includes("sp_message") ||
            (f.name || "").includes("sp_message")) {
          return true;
        }
      }
      return false;
    };

    var isTop = window.self === window.top;

    if (!isTop) {
      // Inside the CMP iframe: only click accept
      for (var i = 0; i < 20; i++) { // ~10 seconds
        var btn = findAcceptButton();
        if (btn) {
          btn.click();
          ctx.state.consentClicked = true;
          yield ctx.Lib.getState(ctx, "Klikket 'Godta alle' på samtykkeboks.", "consentClicked");
          return;
        }
        await sleep(500);
      }
      return;
    }

    // Top frame: wait until the consent box (in an iframe) is gone, up to ~10 seconds
    var seenCmp = false;
    for (var w = 0; w < 20; w++) {
      var inPage = findAcceptButton();
      if (inPage) {
        inPage.click();
        ctx.state.consentClicked = true;
        seenCmp = true;
        await sleep(500);
        continue;
      }
      if (hasCmpIframe()) {
        seenCmp = true;
      } else if (seenCmp || w >= 4) {
        break; // box dismissed, or none ever appeared
      }
      await sleep(500);
    }
    yield ctx.Lib.getState(ctx, seenCmp ? "Samtykkeboks håndtert." : "Fant ingen samtykkeboks.", "consentClicked");

    // Unlock scrolling in case the consent box locked it
    [document.body, document.documentElement].forEach(function (el) {
      el.style.setProperty("overflow", "auto", "important");
      el.style.setProperty("position", "static", "important");
      el.classList.remove("sp-message-open");
    });

    // Autoscroll, ported from Browsertrix' built-in Autoscroll behavior (scrollDown):
    // small steps at a fixed interval, adaptive wait for new content, and stop when
    // the position no longer changes.
    var scrollElem = document.scrollingElement || document.body;
    var origPath = document.location.pathname;
    var scrollInc = Math.min(scrollElem.clientHeight * 0.1, 30);
    var interval = 75;

    var currPos = function () { return Math.round(window.scrollY + window.innerHeight); };
    var canScrollMore = function () {
      return currPos() < Math.max(scrollElem.clientHeight, scrollElem.scrollHeight);
    };
    var waitUntil = async function (pred, pollMs) {
      while (!pred()) await sleep(pollMs);
    };

    var lastScrollHeight = scrollElem.scrollHeight;
    var lastPos = -1;
    var samePos = 0;
    var segments = 1;
    var elapsedWait = 0;

    while (canScrollMore()) {
      if (document.location.pathname !== origPath) break;

      if (scrollElem.scrollHeight > lastScrollHeight) {
        segments++;
        lastScrollHeight = scrollElem.scrollHeight;
      }

      window.scrollBy({ top: scrollInc, left: 0, behavior: "auto" });
      await sleep(interval);

      if (segments === 1) {
        elapsedWait = 2.0;
      } else {
        var waitMs = elapsedWait / (segments - 1);
        var start = Date.now();
        await Promise.race([waitUntil(canScrollMore, interval), sleep(waitMs)]);
        elapsedWait += (Date.now() - start) * 2;
      }

      var pos = currPos();
      if (pos === lastPos) {
        if (++samePos >= 2) break;
      } else {
        samePos = 0;
      }
      lastPos = pos;
      ctx.state.scrolls++;
    }
    yield ctx.Lib.getState(ctx, "Rulling fullført.", "scrolls");
  }
}
