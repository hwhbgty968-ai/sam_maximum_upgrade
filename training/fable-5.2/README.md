# Ezer Fable 5.2 — Free Fine-Tuning & Deployment Guide ($0)

Ezer's **Fable 5.2** works out-of-the-box at **$0/month** on Cloudflare Workers AI's free daily tier (`CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`).

When you want to train and own **your own real custom Fable 5.2 weights** for **$0**, follow these 5 steps:

## 1. Build (or expand) Ezer's training dataset
```bash
node training/fable-5.2/build_dataset.js
```
This creates `training/fable-5.2/fable-5.2-dataset.jsonl`. Add as many curated Sam conversations, homework examples, App Builder templates, and Ezer knowledge Q&As as you want (200–2,000 clean examples give great LoRA alignment).

## 2. Fine-tune for free on Google Colab (T4 GPU)
1. Upload `training/fable-5.2/train_fable_colab.ipynb` to [Google Colab](https://colab.research.google.com).
2. Select **Runtime → Change runtime type → T4 GPU**.
3. Run the cells in order and upload `fable-5.2-dataset.jsonl` when prompted.
4. Training takes ~15–25 minutes for **$0**.

## 3. Publish your weights to Hugging Face Hub (free)
In the final notebook cell, set `HF_REPO` (e.g. `ezer-ai/fable-5.2`) and paste a Hugging Face write token (never commit tokens to git). Your merged weights (and optional GGUF for Ollama) are hosted free on Hugging Face.

## 4. Connect your custom Fable 5.2 weights to Ezer
In **Render → Environment** (or `.env`), set:
```env
FABLE_BASE_URL=https://router.huggingface.co/v1
FABLE_MODEL_ID=your-hf-username/ezer-fable-5.2
FABLE_API_KEY=hf_your_read_token
```
*(Works with any OpenAI-compatible host: Hugging Face Inference, Ollama, vLLM, RunPod, or Modal.)*

## 5. Automatic zero-downtime fallback
Once `FABLE_BASE_URL` is set, Ezer routes `fable-5.2-fast`, `fable-5.2`, and `fable-5.2-deep` to **your own custom weights first**, and seamlessly falls back to **Cloudflare Workers AI** if your custom endpoint is ever sleeping or busy — always at **0 Ezer Credits**.
