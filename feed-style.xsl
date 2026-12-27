<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <xsl:output method="html" encoding="UTF-8" indent="yes" />
  <xsl:template match="/">
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title><xsl:value-of select="/rss/channel/title" /> — Podcast RSS Feed</title>
        <style>
          :root {
            --bg: #12100c;
            --surface: #1b1711;
            --surface-elevated: #241f17;
            --text: #f0e6d2;
            --muted: #b0a38b;
            --accent: #e0b038;
            --border: rgba(240, 230, 210, 0.14);
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 28px 18px 64px;
            background: var(--bg);
            color: var(--text);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
            line-height: 1.6;
          }
          .wrap { max-width: 740px; margin: 0 auto; }
          .top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
          .back {
            color: var(--accent);
            text-decoration: none;
            font-weight: 600;
            font-size: 0.9rem;
          }
          .card {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 18px;
            padding: 22px;
            margin-bottom: 22px;
          }
          .eyebrow {
            font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
            font-size: 0.72rem;
            letter-spacing: 0.12em;
            color: var(--accent);
            text-transform: uppercase;
          }
          h1 {
            margin: 8px 0 6px;
            font-family: Georgia, "Times New Roman", serif;
            font-size: 2rem;
            line-height: 1.15;
          }
          .sub { color: var(--muted); margin: 0 0 16px; }
          .feed-box {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 12px 14px;
            border-radius: 12px;
            background: var(--surface-elevated);
            border: 1px solid var(--border);
            font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
            font-size: 0.82rem;
            word-break: break-all;
          }
          .ep {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 14px;
            padding: 16px 18px;
            margin-bottom: 12px;
          }
          .ep-date {
            font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
            font-size: 0.74rem;
            color: var(--accent);
          }
          .ep h2 {
            margin: 4px 0 6px;
            font-family: Georgia, "Times New Roman", serif;
            font-size: 1.2rem;
          }
          .ep p { margin: 0 0 10px; color: var(--muted); font-size: 0.92rem; }
          .ep a {
            color: var(--accent);
            font-size: 0.84rem;
            font-weight: 600;
            text-decoration: none;
            margin-right: 16px;
          }
          .ep a:hover { text-decoration: underline; }
        </style>
      </head>
      <body>
        <div class="wrap">
          <div class="top">
            <a class="back" href="/">← Back to VK Summary</a>
            <span class="eyebrow">RSS 2.0 PODCAST FEED</span>
          </div>

          <div class="card">
            <span class="eyebrow">SUBSCRIBE IN ANY PODCAST APP</span>
            <h1><xsl:value-of select="/rss/channel/title" /></h1>
            <p class="sub"><xsl:value-of select="/rss/channel/description" /></p>
            <div class="feed-box">
              <span>Copy &amp; paste this URL into Apple Podcasts, Pocket Casts, Overcast, or Antennapod:</span>
              <strong><xsl:value-of select="/rss/channel/link" />/feed.xml</strong>
            </div>
          </div>

          <xsl:for-each select="/rss/channel/item">
            <article class="ep">
              <div class="ep-date"><xsl:value-of select="pubDate" /></div>
              <h2><xsl:value-of select="title" /></h2>
              <p><xsl:value-of select="description" /></p>
              <xsl:if test="link">
                <a href="{link}">Open Edition →</a>
              </xsl:if>
              <xsl:if test="enclosure/@url">
                <a href="{enclosure/@url}">Listen / Download MP3</a>
              </xsl:if>
            </article>
          </xsl:for-each>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
