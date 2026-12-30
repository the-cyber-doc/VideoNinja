# How the screenshots are made

[← User guide](README.md)

Every picture in `images/` is made by Playwright from a throwaway instance filled with sample
content, so they can be made again after a change of the interface:

```bash
cd frontend
npm run docs:screenshots
```

It needs what the development setup needs (README: Development): the backend's virtual
environment in `server/.venv`, `ffmpeg`, `tusd` on `PATH`, Node.js and Playwright's Chromium
(`npx playwright install chromium`). It takes about five minutes and overwrites the images.

What it does (`frontend/playwright.docs.config.ts`, `frontend/tests/docs/`):

1. `backend.sh` builds a fresh instance in `frontend/.docs/` (database with the public test
   admin of `tools/make-dev-db.py`, its own key, media and uploads; tusd and the encoder run in
   the app) and makes the sample clips with ffmpeg: coloured gradients with a moving square and
   the time, no real person and nothing copyrighted.
2. Project `content` (`content.spec.ts`) fills it through the app: users of every role and
   groups, two performers, a proposed technique, five videos uploaded on the upload page and
   encoded, their segments, tags and copyrights, comments, a sample book printed by Chromium,
   uploaded, highlighted and annotated in the viewer. The sample data is in `docs.ts`.
3. Project `screens` (`screens.spec.ts`) takes the screenshots into `docs/user-guide/images/`.
   Chromium cannot play H.265: the published clips are answered with the sample WebM they were
   encoded from, cut at the segment's times.

While working on the screenshots, keep the servers running and re-run only the screens:

```bash
# terminal 1 (frontend/): the instance (wiped and made again at each start)
sh tests/docs/backend.sh 8002 1082
# terminal 2 (frontend/): the app
BUILD_NAME=docs API_URL=http://localhost:8002 TUSD_URL=http://localhost:1082 npm run build
BUILD_NAME=docs API_URL=http://localhost:8002 TUSD_URL=http://localhost:1082 npm run preview -- --port 4185 --strictPort
# terminal 3 (frontend/): once the content, then the screens as often as needed
DOCS_REUSE=1 npx playwright test -c playwright.docs.config.ts --project content
DOCS_REUSE=1 npx playwright test -c playwright.docs.config.ts --project screens --no-deps
```
