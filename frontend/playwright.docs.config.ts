import { defineConfig, devices } from '@playwright/test';

// The user guide's screenshots (docs/user-guide/images/), not a test: `npm run docs:screenshots`.
// A throwaway instance (tests/docs/backend.sh: the public test admin, tusd and the encoder in the
// app), filled through the app (project "content": users, videos uploaded and encoded, segments,
// a book and its notes, comments), then every kind of screen taken (project "screens").
// Ports of their own, so a running dev backend or the browser tests do not interfere.
const API_PORT = 8002;
const TUSD_PORT = 1082;
const APP_PORT = 4185;
// DOCS_REUSE=1: servers already running (started by hand, kept between runs while writing the guide).
const REUSE = !!process.env.DOCS_REUSE;

export default defineConfig({
	testDir: 'tests/docs',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	reporter: 'list',
	timeout: 300_000, // the encodings
	use: {
		...devices['Desktop Chrome'],
		baseURL: `https://localhost:${APP_PORT}`,
		ignoreHTTPSErrors: true,
		locale: 'en-US',
		timezoneId: 'Europe/Paris',
		viewport: { width: 1280, height: 800 },
		deviceScaleFactor: 1,
		serviceWorkers: 'block', // page.route serves the sample clips (Chromium has no H.265)
		actionTimeout: 20_000, // a missing button fails at once, with the page's state
		trace: 'retain-on-failure'
	},
	projects: [
		{ name: 'content', testMatch: 'content.spec.ts' },
		{ name: 'screens', testMatch: 'screens.spec.ts', dependencies: ['content'] }
	],
	webServer: [
		{
			command: `npm run build && npm run preview -- --port ${APP_PORT} --strictPort`,
			url: `https://localhost:${APP_PORT}`,
			ignoreHTTPSErrors: true,
			env: {
				BUILD_NAME: 'docs',
				API_URL: `http://localhost:${API_PORT}`,
				TUSD_URL: `http://localhost:${TUSD_PORT}`
			},
			reuseExistingServer: REUSE,
			timeout: 180_000
		},
		{
			command: `sh tests/docs/backend.sh ${API_PORT} ${TUSD_PORT}`,
			url: `http://localhost:${API_PORT}/health`,
			reuseExistingServer: REUSE,
			timeout: 300_000 // the sample clips, then the catalogue snapshot's compression
		}
	]
});
