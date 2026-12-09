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

    await sleep(1000);

    // Autoscroll until the page height stops growing
    var lastHeight = document.documentElement.scrollHeight;
    var unchanged = 0;
    for (var s = 0; s < 100; s++) {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
      ctx.state.scrolls++;
      await sleep(1500);

      var newHeight = document.documentElement.scrollHeight;
      if (newHeight === lastHeight) {
        if (++unchanged >= 3) break;
      } else {
        unchanged = 0;
      }
      lastHeight = newHeight;
    }
    yield ctx.Lib.getState(ctx, "Rulling fullført.", "scrolls");
  }
}
