(() => {
  const MAX_QUOTE_LEN = 160;
  const CANVAS_W = 1080;
  const CANVAS_H = 2340;
  const TOP_SAFE_Y = Math.round(CANVAS_H * 0.3); // Strict 30% top safe zone (702px)

  const PRESETS = {
    obsidianGold: {
      id: "obsidianGold",
      label: "Obsidian Gold",
      swatch: "linear-gradient(135deg, #0b0a08 45%, #e5b356 100%)",
      bgTop: "#090807",
      bgBottom: "#14110b",
      glowColor: "rgba(229, 179, 86, 0.18)",
      quoteColor: "#f7f1e7",
      metaColor: "#e5b356",
      subMetaColor: "rgba(247, 241, 231, 0.68)",
      watermarkColor: "rgba(229, 179, 86, 0.48)",
      borderColor: "rgba(229, 179, 86, 0.22)",
      isLight: false,
    },
    midnightEditorial: {
      id: "midnightEditorial",
      label: "Midnight Editorial",
      swatch: "linear-gradient(135deg, #101622 45%, #c8b288 100%)",
      bgTop: "#0d121c",
      bgBottom: "#182030",
      glowColor: "rgba(173, 198, 235, 0.14)",
      quoteColor: "#eef2f8",
      metaColor: "#d6be8e",
      subMetaColor: "rgba(238, 242, 248, 0.68)",
      watermarkColor: "rgba(214, 190, 142, 0.5)",
      borderColor: "rgba(214, 190, 142, 0.22)",
      isLight: false,
    },
    warmChampagne: {
      id: "warmChampagne",
      label: "Warm Champagne",
      swatch: "linear-gradient(135deg, #f4ece0 50%, #9b6d22 100%)",
      bgTop: "#f7f0e4",
      bgBottom: "#ebe0cd",
      glowColor: "rgba(170, 122, 42, 0.11)",
      quoteColor: "#1f1912",
      metaColor: "#8f6019",
      subMetaColor: "rgba(31, 25, 18, 0.68)",
      watermarkColor: "rgba(143, 96, 25, 0.55)",
      borderColor: "rgba(143, 96, 25, 0.22)",
      isLight: true,
    },
  };

  let dialogEl = null;
  let exportCanvas = null;
  let previewCanvas = null;
  let rafId = null;
  let lastBlobUrl = null;
  let state = {
    presetId: "obsidianGold",
    quote: "Compounding patience turns ordinary mornings into extraordinary years.",
    title: "VK Summary",
    author: "Morning Edition",
  };
  let defaults = { ...state };

  function clampQuote(raw) {
    return String(raw || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_QUOTE_LEN);
  }

  function wrapParagraph(ctx, text, maxWidth) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let current = "";

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Handle single ultra-long token gracefully
        if (ctx.measureText(word).width > maxWidth) {
          let slice = "";
          for (const ch of word) {
            if (ctx.measureText(slice + ch).width > maxWidth && slice) {
              lines.push(slice);
              slice = ch;
            } else {
              slice += ch;
            }
          }
          current = slice;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  async function renderWallpaperCanvas() {
    if (!exportCanvas || !previewCanvas) return;
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch { /* ignore */ }
    }

    const preset = PRESETS[state.presetId] || PRESETS.obsidianGold;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) return;

    // 1. Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    bgGrad.addColorStop(0, preset.bgTop);
    bgGrad.addColorStop(1, preset.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Soft ambient glow centered safely below the 30% top clock safe zone
    const glow = ctx.createRadialGradient(CANVAS_W * 0.5, 1340, 60, CANVAS_W * 0.5, 1340, 760);
    glow.addColorStop(0, preset.glowColor);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle editorial inset hairline below the 30% top safe zone
    ctx.strokeStyle = preset.borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(72, TOP_SAFE_Y + 42, CANVAS_W - 144, CANVAS_H - (TOP_SAFE_Y + 42) - 110);

    // 3. Dynamic Quote Layout inside Strict Safe Region (y = 840 .. 1910)
    const quoteText = (state.quote || "").trim() || defaults.quote;
    const quoted = `\u201C${quoteText}\u201D`;
    const quoteTop = TOP_SAFE_Y + 150; // 852px
    const quoteMaxBottom = 1860;
    const maxHeight = quoteMaxBottom - quoteTop;
    const maxWidth = CANVAS_W - 220; // 860px

    const len = quoteText.length;
    let fontSize = len <= 60 ? 68 : len <= 105 ? 56 : len <= 140 ? 48 : 44;
    let lines = [];
    let lineHeight = fontSize * 1.4;

    while (fontSize >= 32) {
      ctx.font = `400 ${fontSize}px "Newsreader", Georgia, "Palatino Linotype", serif`;
      lines = wrapParagraph(ctx, quoted, maxWidth);
      lineHeight = Math.round(fontSize * 1.4);
      if (lines.length * lineHeight <= maxHeight) break;
      fontSize -= 2;
    }

    const totalTextH = lines.length * lineHeight;
    let cursorY = quoteTop + Math.max(0, (maxHeight - totalTextH) * 0.44) + fontSize;

    ctx.fillStyle = preset.quoteColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    for (const line of lines) {
      ctx.fillText(line, CANVAS_W / 2, cursorY);
      cursorY += lineHeight;
    }

    // 4. Book Attribution below quote (never overlapping top safe zone or bottom watermark)
    const attrStartY = Math.max(cursorY + 34, 1900);
    ctx.strokeStyle = preset.metaColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(CANVAS_W / 2 - 44, attrStartY - 36);
    ctx.lineTo(CANVAS_W / 2 + 44, attrStartY - 36);
    ctx.stroke();

    const cleanTitle = String(state.title || "").trim().slice(0, 56).toUpperCase();
    const cleanAuthor = String(state.author || "").trim().slice(0, 48);

    if (cleanTitle) {
      ctx.fillStyle = preset.metaColor;
      ctx.font = `600 24px "Cascadia Code", "SFMono-Regular", Consolas, monospace`;
      ctx.fillText(cleanTitle, CANVAS_W / 2, attrStartY + 12);
    }

    if (cleanAuthor) {
      ctx.fillStyle = preset.subMetaColor;
      ctx.font = `italic 30px "Newsreader", Georgia, serif`;
      ctx.fillText(`\u2014 ${cleanAuthor}`, CANVAS_W / 2, attrStartY + (cleanTitle ? 58 : 16));
    }

    // 5. Subtle Bottom Watermark (safely above home indicator bar)
    ctx.fillStyle = preset.watermarkColor;
    ctx.font = `500 24px "Cascadia Code", "SFMono-Regular", Consolas, monospace`;
    ctx.fillText("VK Summary \u2022 2027", CANVAS_W / 2, CANVAS_H - 148);

    // 6. Sync Preview Canvas
    const pCtx = previewCanvas.getContext("2d");
    if (pCtx) {
      pCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      pCtx.drawImage(exportCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
    }

    const overlay = dialogEl?.querySelector(".wp27-clock-overlay");
    if (overlay) {
      overlay.classList.toggle("is-light-bg", Boolean(preset.isLight));
    }
  }

  function scheduleRender() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = null;
      renderWallpaperCanvas();
    });
  }

  function revokeLastBlob() {
    if (lastBlobUrl) {
      URL.revokeObjectURL(lastBlobUrl);
      lastBlobUrl = null;
    }
  }

  function showFallbackImage(blobUrl) {
    const box = dialogEl?.querySelector("#wp27-fallback-box");
    const img = dialogEl?.querySelector("#wp27-fallback-img");
    if (box && img) {
      img.src = blobUrl;
      box.hidden = false;
    }
  }

  async function handleExport() {
    const btn = dialogEl?.querySelector("#wp27-export-btn");
    const statusEl = dialogEl?.querySelector("#wp27-status");
    if (!exportCanvas || !btn) return;

    const origLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Preparing 1080\u00d72340 PNG...";
    if (statusEl) statusEl.textContent = "";

    try {
      await renderWallpaperCanvas();

      const blob = await new Promise((resolve) => {
        exportCanvas.toBlob((b) => resolve(b), "image/png", 1.0);
      });
      if (!blob) throw new Error("Could not generate PNG image.");

      const fileName = "vk-summary-2027-wallpaper.png";
      const file = typeof File === "function" ? new File([blob], fileName, { type: "image/png" }) : null;

      // Prefer Web Share API with file on supported mobile browsers
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: "VK Summary \u2022 2027 Lock-Screen Wallpaper",
          });
          if (statusEl) statusEl.textContent = "Opened share sheet — tap Save Image.";
          return;
        } catch (shareErr) {
          if (shareErr && shareErr.name === "AbortError") {
            if (statusEl) statusEl.textContent = "Share cancelled.";
            return;
          }
        }
      }

      // Desktop & non-Share fallback: download + iOS long-press image reveal
      revokeLastBlob();
      const blobUrl = URL.createObjectURL(blob);
      lastBlobUrl = blobUrl;

      const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

      if (!isIos) {
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = fileName;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (statusEl) statusEl.textContent = "Downloaded 1080\u00d72340 PNG.";
      } else {
        showFallbackImage(blobUrl);
        if (statusEl) statusEl.textContent = "Long-press the wallpaper below to save to Photos.";
      }

      // Also expose preview image subtly if user wants manual save anywhere
      showFallbackImage(blobUrl);
    } catch (err) {
      if (statusEl) statusEl.textContent = err?.message || "Export failed. Please try again.";
    } finally {
      btn.disabled = false;
      btn.textContent = origLabel;
    }
  }

  function buildDialogDom() {
    if (dialogEl) return dialogEl;

    const dlg = document.createElement("dialog");
    dlg.id = "wallpaper-2027-dialog";
    dlg.setAttribute("closedby", "any");
    dlg.setAttribute("aria-labelledby", "wp27-title");

    const presetButtonsHtml = Object.values(PRESETS)
      .map(
        (p) => `
      <button type="button" class="wp27-preset-btn${p.id === state.presetId ? " is-active" : ""}" data-wp27-preset="${p.id}" role="radio" aria-checked="${p.id === state.presetId ? "true" : "false"}">
        <span class="wp27-preset-swatch" style="background: ${p.swatch};" aria-hidden="true"></span>
        <span class="wp27-preset-name">${p.label}</span>
      </button>`,
      )
      .join("");

    dlg.innerHTML = `
      <div class="wp27-header">
        <div>
          <span class="wp27-eyebrow">NEW YEAR EDITION \u2022 JANUARY ONLY</span>
          <h1 id="wp27-title" class="wp27-title">2027 Lock-Screen Wallpaper</h1>
        </div>
        <button type="button" class="wp27-close-btn" id="wp27-close-btn" aria-label="Close wallpaper generator" autofocus>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div class="wp27-studio">
        <div class="wp27-preview-col">
          <div class="wp27-phone-shell">
            <div class="wp27-phone-screen">
              <canvas class="wp27-preview-canvas" id="wp27-preview-canvas" width="540" height="1170" aria-label="Live phone wallpaper preview"></canvas>
              <div class="wp27-clock-overlay" aria-hidden="true">
                <div class="wp27-clock-stack">
                  <div class="wp27-dynamic-island"></div>
                  <span class="wp27-clock-date">Fri, 1 January</span>
                  <span class="wp27-clock-time">9:41</span>
                </div>
                <div class="wp27-safezone-line">
                  <span class="wp27-safezone-tag">30% clock safe zone</span>
                </div>
                <div class="wp27-lock-footer-pills">
                  <span class="wp27-lock-dot"></span>
                  <span class="wp27-lock-dot"></span>
                </div>
                <div class="wp27-home-bar"></div>
              </div>
            </div>
          </div>
          <span class="wp27-preview-caption">Exports crisp 1080 \u00d7 2340 PNG (clock overlay not exported)</span>
          <canvas id="wp27-export-canvas" width="1080" height="2340" hidden aria-hidden="true"></canvas>
        </div>

        <div class="wp27-controls">
          <div class="wp27-field">
            <span class="wp27-label">Style Preset</span>
            <div class="wp27-presets" role="radiogroup" aria-label="Wallpaper color preset">
              ${presetButtonsHtml}
            </div>
          </div>

          <div class="wp27-field">
            <div class="wp27-label-row">
              <label class="wp27-label" for="wp27-quote-input">Lock-Screen Quote</label>
              <span class="wp27-counter" id="wp27-counter">0 / 160</span>
            </div>
            <textarea id="wp27-quote-input" class="wp27-textarea" maxlength="160" rows="3" placeholder="Enter up to 160 characters..."></textarea>
            <div class="wp27-label-row">
              <button type="button" class="wp27-reset-btn" id="wp27-reset-btn">Reset to today's quote</button>
            </div>
          </div>

          <div class="wp27-meta-grid">
            <div class="wp27-field">
              <label class="wp27-label" for="wp27-title-input">Book Title</label>
              <input id="wp27-title-input" class="wp27-input" type="text" maxlength="56" placeholder="Book Title">
            </div>
            <div class="wp27-field">
              <label class="wp27-label" for="wp27-author-input">Author</label>
              <input id="wp27-author-input" class="wp27-input" type="text" maxlength="48" placeholder="Author Name">
            </div>
          </div>

          <div class="wp27-actions">
            <button type="button" class="wp27-export-btn" id="wp27-export-btn">Share / Save 2027 Wallpaper</button>
            <p class="wp27-ios-note">
              iPhone Safari: tap Share above \u2192 Save Image, or long-press the generated image below to save to Photos.
            </p>
            <p class="wp27-status" id="wp27-status" role="status" aria-live="polite"></p>
          </div>

          <div class="wp27-fallback-box" id="wp27-fallback-box" hidden>
            <img id="wp27-fallback-img" class="wp27-fallback-img" alt="Generated 2027 lock-screen wallpaper ready to save">
            <span class="wp27-fallback-hint">Long-press image (or right-click) \u2192 Save to Photos</span>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(dlg);
    dialogEl = dlg;
    exportCanvas = dlg.querySelector("#wp27-export-canvas");
    previewCanvas = dlg.querySelector("#wp27-preview-canvas");

    dlg.querySelector("#wp27-close-btn")?.addEventListener("click", () => dlg.close());

    // Safari fallback for closedby="any" using pointerdown + pointerup bounds check
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const isOutside = (ev) => {
        const r = dlg.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      let pressedOutside = false;
      dlg.addEventListener("pointerdown", (ev) => {
        pressedOutside = isOutside(ev);
      });
      dlg.addEventListener("pointerup", (ev) => {
        if (pressedOutside && isOutside(ev)) dlg.close();
      });
    }

    dlg.addEventListener("close", () => {
      dlg.returnValue = "";
    });

    dlg.querySelectorAll("[data-wp27-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.presetId = btn.dataset.wp27Preset;
        dlg.querySelectorAll("[data-wp27-preset]").forEach((other) => {
          const active = other === btn;
          other.classList.toggle("is-active", active);
          other.setAttribute("aria-checked", active ? "true" : "false");
        });
        scheduleRender();
      });
    });

    const quoteInput = dlg.querySelector("#wp27-quote-input");
    const titleInput = dlg.querySelector("#wp27-title-input");
    const authorInput = dlg.querySelector("#wp27-author-input");
    const counterEl = dlg.querySelector("#wp27-counter");

    const syncCounter = (val) => {
      const len = String(val || "").length;
      if (counterEl) {
        counterEl.textContent = `${len} / ${MAX_QUOTE_LEN}`;
        counterEl.classList.toggle("is-limit", len >= MAX_QUOTE_LEN);
      }
    };

    quoteInput?.addEventListener("input", () => {
      state.quote = quoteInput.value.slice(0, MAX_QUOTE_LEN);
      syncCounter(state.quote);
      scheduleRender();
    });

    titleInput?.addEventListener("input", () => {
      state.title = titleInput.value;
      scheduleRender();
    });

    authorInput?.addEventListener("input", () => {
      state.author = authorInput.value;
      scheduleRender();
    });

    dlg.querySelector("#wp27-reset-btn")?.addEventListener("click", () => {
      state.quote = defaults.quote;
      state.title = defaults.title;
      state.author = defaults.author;
      if (quoteInput) quoteInput.value = state.quote;
      if (titleInput) titleInput.value = state.title;
      if (authorInput) authorInput.value = state.author;
      syncCounter(state.quote);
      scheduleRender();
    });

    dlg.querySelector("#wp27-export-btn")?.addEventListener("click", handleExport);

    return dlg;
  }

  function openWallpaperModal(opts = {}) {
    const dlg = buildDialogDom();
    const initialQuote = clampQuote(opts.quote) || defaults.quote;
    const initialTitle = String(opts.title || "").trim() || defaults.title;
    const initialAuthor = String(opts.author || "").trim() || defaults.author;

    defaults = { presetId: state.presetId, quote: initialQuote, title: initialTitle, author: initialAuthor };
    state.quote = initialQuote;
    state.title = initialTitle;
    state.author = initialAuthor;

    const quoteInput = dlg.querySelector("#wp27-quote-input");
    const titleInput = dlg.querySelector("#wp27-title-input");
    const authorInput = dlg.querySelector("#wp27-author-input");
    const counterEl = dlg.querySelector("#wp27-counter");
    const statusEl = dlg.querySelector("#wp27-status");
    const fallbackBox = dlg.querySelector("#wp27-fallback-box");

    if (quoteInput) quoteInput.value = state.quote;
    if (titleInput) titleInput.value = state.title;
    if (authorInput) authorInput.value = state.author;
    if (counterEl) {
      counterEl.textContent = `${state.quote.length} / ${MAX_QUOTE_LEN}`;
      counterEl.classList.toggle("is-limit", state.quote.length >= MAX_QUOTE_LEN);
    }
    if (statusEl) statusEl.textContent = "";
    if (fallbackBox) fallbackBox.hidden = true;

    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    renderWallpaperCanvas();
  }

  window.VKWallpaper2027 = { open: openWallpaperModal };
})();
