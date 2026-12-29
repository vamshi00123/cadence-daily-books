# VK Manager

A calm, minimalist all-in-one AI Chat, Agent Roster, Outputs Vault, and Google Colab GPU Bridge built in Next.js + SQLite (`node:sqlite`).

## Features
- **Instant Model Switching in One Webpage:** Switch between Anthropic Claude, Google Gemini, OpenAI, OpenRouter (cloud-hosted open-source models like DeepSeek R1 & Qwen 2.5), Groq (GPT-OSS 120B), and your **Google Colab GPU**.
- **Google Colab Zero-Error Bridge:** Server-side proxy calls prevent browser CORS errors; automatic cloud fallback kicks in if Colab sleeps or times out.
- **Unified Chat + Task Assignment:** Mention `@research`, `@architect`, `@strategist`, or `@outreach`, toggle **Assign as Task** (or type `/assign`) to save structured deliverables to **Outputs**, or toggle **Compare Models** for side-by-side answers.
- **Agents, Charts & Outputs:** Human-in-the-loop approvals, 3 clean Recharts performance charts, and a slide-over Markdown Artifact Reader.

## Run Locally

```bash
cd "d:\Book reading Web\vk-manager"
npm install
npm run dev
```

Open `http://localhost:3000`.

## Connect Google Colab (Zero Local GPU Needed)
1. Upload `colab/VK_Manager_Colab_Bridge.ipynb` (or `colab/vk_colab_bridge.py`) to Google Colab with a **T4 GPU** runtime.
2. Run the cells. It prints a JSON bundle containing your `tunnelUrl` and `authToken`.
3. In VK Manager, click **Connect Colab** (top right) or **Providers & Colab** (bottom left) and paste the JSON bundle.
