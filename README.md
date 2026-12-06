# تقييم مرام إسماعيل

React / Express / tRPC / Drizzle starter, adapted from the Sandbox web-db-user template.

- `pnpm dev`: development server; honors `PORT` (default 3000).
- `pnpm build` / `pnpm start`: build and serve `dist/index.js` and `dist/public/`.
- `pnpm db:migrate`: apply checked-in migrations. `pnpm db:push`: generate and apply new schema changes.
- `pnpm check` / `pnpm test`: types and application tests.

Start with the Webdev skill's default-template guide. Platform login, storage, payments and service contracts live in its shared references; read the relevant capability before extending its helper.

`server/_core/publicConfig.ts` exposes only named public runtime values. Private keys stay server-side. The platform serves managed `/manus-storage/` assets; the application does not register a second proxy.

Review notifications use Resend through the server-only `RESEND_API_KEY`, `EMAIL_FROM`, and `NOTIFICATION_EMAIL` variables. The default recipient is `maramesmaeil353@gmail.com`; if the API key is absent or email delivery fails, the review remains saved and the server logs the notification issue.

Platform configuration is readable and editable through `webdev.config`. Default settings are initial values, not enforced constraints. The agent may modify the files, commands and configuration or follow the flexible guide for another stack.


## Daily community ratings

Signed-in Manus users can submit one rating per Cairo calendar day (and edit their own rating for that day). A submit is stored separately from the original private daily notebook. Only the configured owner can read the community inbox; reviewers can only read their own submission. A successful save triggers a Resend email to `NOTIFICATION_EMAIL`.

Apply the new database migration before enabling the feature:

```bash
pnpm db:migrate
```

## Vercel deployment

The project includes an Express serverless entry point at `api/index.ts` and a `vercel.json` rewrite configuration. Import the GitHub repository into Vercel, use the default `pnpm build` build command, and configure these environment variables for **Production, Preview, and Development** as appropriate:

- `DATABASE_URL`: MySQL connection string for a persistent hosted database
- `MANUS_PROJECT_ID`: Manus project/app ID used by the existing login flow
- `MANUS_JWT_SECRET`: long random secret used to sign session cookies
- `MANUS_OAUTH_API_URL`: Manus OAuth API base URL
- `MANUS_OAUTH_PORTAL_URL`: Manus login portal URL exposed to the browser
- `MARAMRATE_OWNER_EMAIL`: email address of the Manus account that owns the site
- `RESEND_API_KEY`: server-only Resend API key
- `EMAIL_FROM`: sender address verified in Resend (the Resend test sender can only deliver to verified recipients)
- `NOTIFICATION_EMAIL`: inbox that receives each rating notification (defaults to `maramesmaeil353@gmail.com`)
- `MANUS_API_URL` and `MANUS_API_BROWSER_KEY`: only if required by the existing browser-side Manus integrations

After adding the production environment variables, run the migration against the hosted database once. Register the exact Vercel deployment URL plus `/api/oauth/callback` as an allowed OAuth redirect URI in the Manus project settings. Redeploy after changing environment variables or OAuth redirect settings.

Do not commit real credentials or paste them into source files. Verify the production health endpoint at `/api/health`, then test a non-owner Manus login, a daily submission, the owner inbox, and email delivery.
