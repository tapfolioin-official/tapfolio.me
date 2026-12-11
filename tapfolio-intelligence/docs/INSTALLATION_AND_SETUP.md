# Tapfolio Intelligence — Installation, Model Setup & Packaging Guide

## 1. Local AI Setup (Ollama — Primary Free Option)
1. Install Ollama from [https://ollama.com/](https://ollama.com/) on macOS, Windows, or Linux.
2. Start the Ollama service (`ollama serve` or launch the Ollama desktop app).
3. Recommended models by hardware:
   - **8 GB RAM:** `ollama pull qwen2.5:3b`
   - **16 GB RAM (Recommended):** `ollama pull qwen2.5:7b` or `ollama pull llama3.1:8b`
   - **Local RAG Embeddings:** `ollama pull nomic-embed-text`
4. In **AI Models & Providers**, verify Ollama status shows `Running`, select your default model, and keep **Local-Only Privacy Mode** enabled so no Tapfolio data leaves your machine.

## 2. Hugging Face Integration
1. Create a read access token (`hf_...`) at [https://huggingface.co/settings/tokens](https://huggingface.co/settings/tokens).
2. Enter the token in **AI Models & Providers → Hugging Face Integration** and click **Validate Token**.
3. **Local GGUF Downloads (Free):** Search GGUF models, click **Inspect GGUF Files** to verify the license, quantization (`Q4_K_M`, `Q5_K_M`), and estimated RAM, then download and import into Ollama or `llama.cpp`.
4. **Hosted Inference Providers (Metered):** Hosted inference uses Hugging Face Inference Providers quota and is subject to rate limits/billing. Tapfolio Intelligence never silently switches from local inference to hosted inference.

## 3. Tapfolio Connection
- **Integrated Web Admin:** Navigate to `/admin/intelligence` or click the floating **Intelligence** button in the Tapfolio Admin Panel.
- **Standalone Desktop App:** Open **Settings**, enter your Tapfolio URL (`https://www.tapfolio.me` or `http://localhost:3000`), and sign in with your authorized Tapfolio Admin account.

## 4. Building & Packaging the Desktop Application (Tauri v2)
Prerequisites on the build machine:
- Node.js 20+
- Rust toolchain (`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`)
- Platform SDKs: Xcode Command Line Tools (macOS), WebView2 + MSVC Build Tools (Windows), `libwebkit2gtk-4.1-dev` (Linux)

Build commands:
```bash
cd tapfolio-intelligence/apps/desktop
npm install
npm run build        # Verifies TypeScript + Vite frontend bundle
npm run tauri build  # Produces .dmg/.app (macOS), .msi/.exe (Windows), .deb/.AppImage (Linux)
```
