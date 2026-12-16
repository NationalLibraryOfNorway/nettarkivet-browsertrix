class UnitePlayerBehavior {
  static id = "UnitePlayerBehavior";

  static isMatch() {
    return (
      /(^|\.)grenda\.no$/.test(window.location.hostname) ||
      !!document.querySelector("unite-player")
    );
  }

  static init() {
    return {
      state: { players: 0, loaded: 0, played: 0, finished: 0, failed: 0 },
    };
  }

  async *run(ctx) {
    var sleep = function (ms) {
      var fn = (ctx.Lib && ctx.Lib.sleep) || ctx.sleep;
      return typeof fn === "function"
        ? fn(ms)
        : new Promise(function (r) { setTimeout(r, ms); });
    };

    // Tunables
    var LOAD_TIMEOUT_MS = 15000;   // wait for <mux-player> to be created after scroll
    var PLAY_TIMEOUT_MS = 120000;  // max time per video
    var PLAYBACK_RATE = 2;         // all segments are still fetched
    var STALL_LIMIT_MS = 15000;    // give up if currentTime does not move

    // 1. Dismiss a consent box if there is one, and unlock scrolling.
    var ACCEPT_TEXTS = ["godta alle", "aksepter alle", "tillat alle", "accept all", "godta og lukk", "jeg godtar", "godta"];
    var buttons = document.querySelectorAll("button, a, [role='button']");
    for (var b = 0; b < buttons.length; b++) {
      var t = (buttons[b].innerText || buttons[b].textContent || "").trim().toLowerCase();
      if (ACCEPT_TEXTS.indexOf(t) !== -1) {
        buttons[b].click();
        await sleep(500);
        break;
      }
    }
    [document.body, document.documentElement].forEach(function (el) {
      el.style.setProperty("overflow", "auto", "important");
      el.style.setProperty("position", "static", "important");
    });

    // 1b. Make sure the Mux Player bundle from jsDelivr is archived. grenda.no loads two
    // player builds; which one wins is a race. The build from cdn.unite.as/cdn.mentormedier.no
    // loads mux-player from jsDelivr, the one from cdn.grenda.no loads its own copy. If only
    // the latter wins during the crawl, replay can end up using the former and fail with
    // "Failed to load Mux Player script" because the jsDelivr file was never recorded.
    var MUX_PLAYER_URL = "https://cdn.jsdelivr.net/npm/@mux/mux-player@latest/dist/mux-player.js";
    try {
      var muxResp = await fetch(MUX_PLAYER_URL);
      await muxResp.arrayBuffer(); // read the full body so it is recorded
      yield ctx.Lib.getState(ctx, "Hentet mux-player fra jsDelivr (" + muxResp.status + ").", "players");
    } catch (e) {
      yield ctx.Lib.getState(ctx, "Kunne ikke hente mux-player fra jsDelivr: " + e, "players");
    }

    // 2. Find players (unite-player renders into its shadow root only when visible).
    var players = Array.prototype.slice.call(document.querySelectorAll("unite-player"));
    ctx.state.players = players.length;
    yield ctx.Lib.getState(ctx, "Fant " + players.length + " unite-player-elementer.", "players");

    var getMux = function (player) {
      return player.shadowRoot ? player.shadowRoot.querySelector("mux-player") : null;
    };

    for (var i = 0; i < players.length; i++) {
      var player = players[i];
      var videoId = player.getAttribute("video-id") || "?";

      // Scroll the player into view (also moves horizontal carousels) so that the
      // player's IntersectionObserver fires and it fetches video-info.
      player.scrollIntoView({ block: "center", inline: "center", behavior: "auto" });
      window.dispatchEvent(new Event("scroll"));

      var mux = null;
      var waited = 0;
      while (!(mux = getMux(player)) && waited < LOAD_TIMEOUT_MS) {
        await sleep(250);
        waited += 250;
        if (waited % 2000 === 0) {
          player.scrollIntoView({ block: "center", inline: "center", behavior: "auto" });
        }
      }
      if (!mux) {
        ctx.state.failed++;
        yield ctx.Lib.getState(ctx, "Ingen mux-player for video " + videoId + " (timeout).", "failed");
        continue;
      }
      ctx.state.loaded++;

      try {
        mux.muted = true;
        mux.playbackRate = PLAYBACK_RATE;
        await mux.play();
        ctx.state.played++;
      } catch (e) {
        ctx.state.failed++;
        yield ctx.Lib.getState(ctx, "play() feilet for video " + videoId + ": " + e, "failed");
        continue;
      }
      yield ctx.Lib.getState(ctx, "Spiller av video " + videoId + ".", "played");

      // Wait for the video to end (or stall / time out).
      var elapsed = 0;
      var lastTime = -1;
      var stalled = 0;
      while (elapsed < PLAY_TIMEOUT_MS) {
        if (mux.ended) break;
        var dur = mux.duration;
        if (dur && isFinite(dur) && mux.currentTime >= dur - 0.2) break;
        if (mux.paused) {
          try { await mux.play(); } catch (e) { /* ignore */ }
        }
        if (mux.currentTime === lastTime) {
          stalled += 500;
          if (stalled >= STALL_LIMIT_MS) break;
        } else {
          stalled = 0;
          lastTime = mux.currentTime;
        }
        await sleep(500);
        elapsed += 500;
      }

      var finished = mux.ended || (mux.duration && mux.currentTime >= mux.duration - 0.5);
      if (finished) ctx.state.finished++;
      try { mux.pause(); } catch (e) { /* ignore */ }
      yield ctx.Lib.getState(
        ctx,
        "Video " + videoId + (finished ? " ferdig" : " avbrutt") + " ved " + Math.round(mux.currentTime || 0) + "/" + Math.round(mux.duration || 0) + " s.",
        "finished"
      );
    }
  }
}
