# Shape of a Story

A small p5.js app that generates Vonnegut-style story arcs with an LLM assist.

## Prerequisites
- Node.js 18+

## Environment
Create a `.env` file in the project root with:

```
OPENAI_API_KEY=sk-REPLACE_ME
# Optional overrides
# OPENAI_BASE_URL=https://api.openai.com
# PORT=8080
```

The server reads your key from `process.env.OPENAI_API_KEY`. Do not commit your real `.env`.

## Install and Run
```
npm install
OPENAI_API_KEY=sk-yourkey node server.js
```
Or with a local `.env` using a process manager (e.g., `npm scripts` or `dotenv-cli`).

## Development Notes
- API key is never exposed to the browser; the client calls `/api/chat` on the local server.
- You can change the model on the client (`sketch.js`) or pass it through the proxy; the server validates and forwards `model`, `messages`, and `temperature` only.

## Deploying to GitHub
1. Initialize and commit locally (if not already):
```
git init
git add .
git commit -m "Initial commit"
```
2. Create a new GitHub repo, then add the remote and push:
```
git remote add origin https://github.com/<your-username>/<repo-name>.git
git branch -M main
git push -u origin main
```

## Deploying the App
Deploy on any Node host (Render, Fly.io, Railway, Heroku, etc.). Set environment variables on the host:
- `OPENAI_API_KEY`
- (optional) `OPENAI_BASE_URL`
- (optional) `PORT`

Then start the server (e.g., `node server.js`).

## Security
- `.gitignore` excludes `.env` so secrets are not committed.
- Rotate any previously committed keys.
# shapeofstories
# shapeofstories
