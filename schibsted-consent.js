class SchibstedConsentBehavior {
  static id = "SchibstedConsentBehavior";

  static isMatch() {
    return true;
  }

  static init() {
    return { state: { consentClicked: false } };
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

    var isTop = window.self === window.top;
    var attempts = 20; // ~10 seconds

    for (var i = 0; i < attempts; i++) {
      var btn = findAcceptButton();
      if (btn) {
        btn.click();
        ctx.state.consentClicked = true;
        yield ctx.Lib.getState(ctx, "Klikket 'Godta alle' på samtykkeboks.", "consentClicked");
        return;
      }
      await sleep(500);
    }

    if (isTop) {
      yield ctx.Lib.getState(ctx, "Fant ingen samtykkeboks.", "consentClicked");
    }
  }
}
