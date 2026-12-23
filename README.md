# AI Agent (Vercel version of Agent.ipynb)

## Deploy (no coding needed)
1. Create a key at https://openrouter.ai/keys (free account).
2. Unzip this folder. Create a new GitHub repository, choose "uploading an existing file",
   and drag in everything inside `ai-agent` (keep the `app` and `lib` folders). Commit.
3. At https://vercel.com/new, sign in with GitHub and import the repository.
4. Under Environment Variables add `OPENROUTER_API_KEY` with your key. Click Deploy.
5. Open the `...vercel.app` link, send a message, attach a PDF. Then share the link.

Changing a variable later needs a redeploy.

## Before sharing widely
- **Quota:** free OpenRouter models allow about 50 requests a day for your whole account
  (about 1,000 a day after you have bought $10 of credits once). Visitors can add their own key in Settings.
- **Limits:** add Upstash Redis (Vercel > Storage / Marketplace) and set `UPSTASH_REDIS_REST_URL`
  and `UPSTASH_REDIS_REST_TOKEN`. Without it, limits are only approximate.
  After buying credits, raise `DAILY_LIMIT_TOTAL` (default 200).
- **Privacy:** free model providers may log messages. The app tells users this.
- **Vercel Hobby** is for non-commercial use. Use Pro if you earn money from it.

All settings are listed in `.env.example`.

## Run on your computer (Node 22+)
    cp .env.example .env.local    # add your key
    npm install
    npm run dev

## Differences from the notebook
| Notebook | This app |
|---|---|
| Qwen2.5-VL-3B on Colab GPU | Hosted vision models via OpenRouter |
| Google Drive memory (shared by all visitors) | Private storage in each visitor's browser |
| Python file reading | Files read in the browser |

Old Drive chats and facts are not moved over.
