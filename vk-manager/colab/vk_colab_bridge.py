"""
VK Manager — Google Colab Bridge Server
Run inside Google Colab to expose any HuggingFace / Ollama / Custom Python Agent
to VK Manager with zero CORS issues and automatic Cloudflare Tunnel provisioning.
"""

import json
import os
import re
import secrets
import subprocess
import threading
import time
from typing import Any, Dict, List, Optional

import torch
import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# ---------------------------------------------------------------------------
# 1. Configuration (edit MODEL_ID to any HuggingFace open-source model)
# ---------------------------------------------------------------------------
MODEL_ID = os.environ.get("VK_MODEL_ID", "Qwen/Qwen2.5-1.5B-Instruct")
AUTH_TOKEN = os.environ.get("VK_COLAB_SECRET", f"vk-{secrets.token_urlsafe(16)}")
PORT = int(os.environ.get("VK_PORT", "8000"))

# Optional: if your VK Manager is hosted on a public URL, set it here for auto-registration
VK_MANAGER_PUBLIC_URL = os.environ.get("VK_MANAGER_PUBLIC_URL", "").strip()

# ---------------------------------------------------------------------------
# 2. Load Open-Source Model onto Colab GPU (with clean CPU fallback if needed)
# ---------------------------------------------------------------------------
device = "cuda" if torch.cuda.is_available() else "cpu"
gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU Runtime"
vram_gb = (
    round(torch.cuda.get_device_properties(0).total_memory / (1024**3))
    if torch.cuda.is_available()
    else 0
)

print(f"[VK Colab] Loading {MODEL_ID} on {gpu_name} ({vram_gb} GB VRAM)...")
from transformers import AutoModelForCausalLM, AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)
model = AutoModelForCausalLM.from_pretrained(
    MODEL_ID,
    torch_dtype=torch.float16 if device == "cuda" else torch.float32,
    device_map="auto" if device == "cuda" else None,
)
print(f"[VK Colab] Model loaded successfully.")

# ---------------------------------------------------------------------------
# 3. FastAPI OpenAI-Compatible + Agent Endpoint
# ---------------------------------------------------------------------------
app = FastAPI(title="VK Manager Colab Bridge")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def verify_auth(authorization: Optional[str] = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    token = authorization.removeprefix("Bearer ").strip()
    if token != AUTH_TOKEN:
        raise HTTPException(status_code=403, detail="Invalid Colab secret token")


class MessageItem(BaseModel):
    role: str
    content: str


class ChatCompletionRequest(BaseModel):
    model: Optional[str] = MODEL_ID
    messages: List[MessageItem]
    agent_handle: Optional[str] = None
    temperature: float = 0.6
    max_tokens: int = 1024
    stream: bool = False


@app.get("/health")
def health():
    return {
        "ok": True,
        "gpu": gpu_name,
        "vram_gb": vram_gb,
        "models": [MODEL_ID],
        "agents": ["@research", "@coder"],
    }


@app.post("/v1/chat/completions", dependencies=[Depends(verify_auth)])
def chat_completions(req: ChatCompletionRequest) -> Dict[str, Any]:
    chat_messages = [{"role": m.role, "content": m.content} for m in req.messages]

    if hasattr(tokenizer, "apply_chat_template"):
        prompt_text = tokenizer.apply_chat_template(
            chat_messages, tokenize=False, add_generation_prompt=True
        )
    else:
        prompt_text = "\n".join(f"{m['role']}: {m['content']}" for m in chat_messages) + "\nassistant:"

    inputs = tokenizer(prompt_text, return_tensors="pt").to(model.device)
    prompt_tokens = inputs["input_ids"].shape[1]

    with torch.no_grad():
        output_ids = model.generate(
            **inputs,
            max_new_tokens=min(req.max_tokens, 1500),
            do_sample=req.temperature > 0,
            temperature=max(req.temperature, 0.01),
            pad_token_id=tokenizer.eos_token_id,
        )

    generated_ids = output_ids[0][prompt_tokens:]
    reply = tokenizer.decode(generated_ids, skip_special_tokens=True).strip()
    completion_tokens = len(generated_ids)

    return {
        "id": f"vkcolab-{int(time.time())}",
        "object": "chat.completion",
        "model": req.model or MODEL_ID,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": reply},
                "finish_reason": "stop",
            }
        ],
        "usage": {
            "prompt_tokens": int(prompt_tokens),
            "completion_tokens": int(completion_tokens),
            "total_tokens": int(prompt_tokens + completion_tokens),
        },
    }


# ---------------------------------------------------------------------------
# 4. Launch Uvicorn + Cloudflare Quick Tunnel & Print 1-Click Bundle
# ---------------------------------------------------------------------------
def ensure_cloudflared():
    if subprocess.run(["which", "cloudflared"], capture_output=True).returncode == 0:
        return "cloudflared"
    print("[VK Colab] Downloading cloudflared...")
    subprocess.run(
        [
            "wget",
            "-q",
            "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64",
            "-O",
            "/usr/local/bin/cloudflared",
        ],
        check=True,
    )
    subprocess.run(["chmod", "+x", "/usr/local/bin/cloudflared"], check=True)
    return "/usr/local/bin/cloudflared"


def start_tunnel():
    bin_path = ensure_cloudflared()
    proc = subprocess.Popen(
        [bin_path, "tunnel", "--url", f"http://127.0.0.1:{PORT}"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    tunnel_url = None
    for line in proc.stdout:
        match = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", line)
        if match:
            tunnel_url = match.group(0)
            bundle = json.dumps(
                {
                    "tunnelUrl": tunnel_url,
                    "authToken": AUTH_TOKEN,
                    "gpuName": gpu_name,
                    "vramGb": vram_gb,
                    "models": [MODEL_ID],
                }
            )
            print("\n" + "=" * 72)
            print("VK MANAGER COLAB CONNECTION READY")
            print("Copy this JSON bundle into VK Manager -> Connectivity -> Import Colab:")
            print(bundle)
            print("=" * 72 + "\n")

            if VK_MANAGER_PUBLIC_URL:
                try:
                    import urllib.request

                    req = urllib.request.Request(
                        f"{VK_MANAGER_PUBLIC_URL.rstrip('/')}/api/colab",
                        data=bundle.encode("utf-8"),
                        headers={"Content-Type": "application/json"},
                        method="POST",
                    )
                    urllib.request.urlopen(req, timeout=10)
                    print("[VK Colab] Auto-registered with VK Manager!")
                except Exception as exc:
                    print(f"[VK Colab] Auto-register skipped: {exc}")
            break


if __name__ == "__main__":
    threading.Thread(
        target=lambda: uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning"),
        daemon=True,
    ).start()
    time.sleep(2)
    start_tunnel()
    while True:
        time.sleep(60)
