(() => {
  const THEME_KEY = "cadence_theme_v2";
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_KEY) || '"midnight"');
    if (saved && saved !== "midnight") document.documentElement.setAttribute("data-theme", saved);
  } catch { /* ignore */ }

  const urlEl = document.getElementById("rss-feed-url");
  const copyBtn = document.getElementById("copy-rss-btn");
  const listEl = document.getElementById("podcast-episodes-list");

  const resolvedRssUrl = `${window.location.origin}/feed.xml`;
  if (urlEl) urlEl.textContent = resolvedRssUrl;

  fetch("/api/public-config", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((cfg) => {
      if (cfg?.appUrl && urlEl) {
        urlEl.textContent = `${String(cfg.appUrl).replace(/\/+$/, "")}/feed.xml`;
      }
    })
    .catch(() => {});

  copyBtn?.addEventListener("click", async () => {
    const value = urlEl ? urlEl.textContent.trim() : resolvedRssUrl;
    try {
      await navigator.clipboard.writeText(value);
      copyBtn.textContent = "Copied!";
      setTimeout(() => { copyBtn.textContent = "Copy RSS URL"; }, 1800);
    } catch {
      copyBtn.textContent = "Select & Copy Above";
    }
  });

  fetch("data/books.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((payload) => {
      if (!listEl || !payload?.books?.length) return;
      listEl.replaceChildren();
      payload.books.slice(0, 30).forEach((b) => {
        const card = document.createElement("article");
        card.className = "clean-card";
        card.style.marginBottom = "12px";

        const meta = document.createElement("span");
        meta.className = "eyebrow mono";
        meta.textContent = `${b.date} · ${b.category || "Book Summary"} · ${b.listenMinutes || 10} min`;

        const h3 = document.createElement("h3");
        h3.style.fontFamily = "var(--font-serif)";
        h3.style.margin = "6px 0";
        h3.textContent = `${b.title} — ${b.author}`;

        const desc = document.createElement("p");
        desc.style.color = "var(--text-muted)";
        desc.style.margin = "0 0 12px";
        desc.style.fontSize = "0.92rem";
        desc.textContent = b.hook || b.coreThesis || "";

        const actions = document.createElement("div");
        actions.style.display = "flex";
        actions.style.gap = "16px";
        actions.style.flexWrap = "wrap";

        const openLink = document.createElement("a");
        openLink.href = `./#${encodeURIComponent(b.id)}`;
        openLink.className = "legal-link";
        openLink.textContent = "Open Edition →";
        actions.appendChild(openLink);

        if (b.audioUrl) {
          const mp3Link = document.createElement("a");
          mp3Link.href = b.audioUrl;
          mp3Link.className = "legal-link";
          mp3Link.textContent = "Listen / Download MP3";
          actions.appendChild(mp3Link);
        }

        card.append(meta, h3, desc, actions);
        listEl.appendChild(card);
      });
    })
    .catch(() => {});
})();
