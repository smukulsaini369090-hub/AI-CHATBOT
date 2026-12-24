# Monetization Setup Guide — ₹0 Fixed Cost, ~98% Developer Profit

Nexus AI 3D uses a **Hybrid Zero-Cost Revenue Model** (similar to TypingMind and Obsidian Catalyst):
- **Core AI & Workspace (`₹0` Forever):** Users bring their own free/paid Google Gemini API keys — **you pay ₹0 in token bills**.
- **Optional One-Time Studio Packs (`₹99` / `₹499`):** Local-only Power-User utilities (White-Label Branded Client Reports, Token-Spend Audit CSV, Pro Engineering Gem & Prompt Pack, Commercial Deliverable License) signed with **Ed25519**. **Zero monthly server cost, ~98% profit after payment gateway fee (~2%).**

## 5-Minute Live Activation (Free Razorpay Account)

1. **Generate your offline Ed25519 keypair (run once locally):**
   ```powershell
   node scripts/mint-license.mjs --init
   ```
   - Keep `nexus-private.pem` **strictly offline** (NEVER commit it to git).
   - Copy the printed `NEXUS_LICENSE_PUBLIC_KEY=...` value.

2. **Create 2 free Razorpay Payment Links** (Dashboard → Payment Links → ₹0 setup/monthly fee):
   - **Power-User Studio (`₹99` one-time):** copy URL → `https://rzp.io/l/...`
   - **Commercial / Agency (`₹499` one-time):** copy URL → `https://rzp.io/l/...`

3. **Add 3 Environment Variables in Vercel → Settings → Environment Variables:**
   ```env
   NEXUS_LICENSE_PUBLIC_KEY=-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----
   NEXT_PUBLIC_RAZORPAY_LINK_POWER=https://rzp.io/l/your_99_link
   NEXT_PUBLIC_RAZORPAY_LINK_COMMERCIAL=https://rzp.io/l/your_499_link
   ```
   Redeploy Vercel. The **Free/Pro** modal automatically switches to live ₹99 / ₹499 checkout links and enables `/api/license/verify`.

4. **Issue a buyer's signed license key after payment confirmation:**
   ```powershell
   node scripts/mint-license.mjs --key nexus-private.pem --tier power --email buyer@example.com
   ```
   Send the printed `NXPRO.<payload>.<signature>` string to the buyer. They paste it in **Free/Pro → Activate License Key** to unlock all Studio features locally.

*(Optional: you can automate email delivery later using a Razorpay `payment.captured` webhook + Resend free tier once sales scale.)*
