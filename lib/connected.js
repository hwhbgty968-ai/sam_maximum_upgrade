// Connected accounts: members log in to their own accounts (OAuth) or paste their own personal token / key
// so Sam can really do things there for them: send emails, add calendar events, save docs, create issues/tasks,
// manage designs, playlists, deploys, CRM lookups, and more.
//
// Safety rules:
// - OAuth providers work once Ezer's Creator registers Ezer with that company and sets the Client ID & Secret
//   (either as environment variables on Render OR encrypted inside Ezer's admin setup panel).
// - Services that also support personal access tokens / API keys can be connected per user right away.
// - Tokens and saved OAuth secrets are encrypted (AES-256-GCM) before they're stored and never sent to the browser.
// - OAuth login uses a one-time "state" (and PKCE where supported) tied to the person's session.
// - Anything that changes something (send, create, save) needs the person to press a button and confirm.
// - Disconnect deletes the user's tokens straight away.
const crypto = require("crypto");
const { db } = require("./db");

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
let fetchImpl = (...a) => fetch(...a);
const _setFetch = f => { fetchImpl = f; };
let smtpSendImpl = null;
const _setSmtpSend = f => { smtpSendImpl = f; };
let KEY = null;
function setSecret(secret) { KEY = crypto.createHash("sha256").update("ezer-connected-accounts:" + String(process.env.TOKEN_ENCRYPTION_KEY || secret)).digest(); }
function enc(text) {
  if (text == null) return null;
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const out = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), out.toString("base64")].join(".");
}
function dec(s) {
  if (!s) return null;
  const [v, iv, tag, data] = String(s).split(".");
  if (v !== "v1") return null;
  const d = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}

const UA = "Ezer (https://ezer.uk)";

// In-memory cache of OAuth client credentials saved by admins in app_settings (encrypted at rest).
// Environment variables always take priority when present.
const dbOAuth = new Map();

const CATEGORIES = Object.freeze([
  { id: "all", label: "All apps" },
  { id: "email", label: "Email & Calendar" },
  { id: "files", label: "Files & Docs" },
  { id: "productivity", label: "Productivity" },
  { id: "dev", label: "Dev & Cloud" },
  { id: "messaging", label: "Messaging" },
  { id: "design", label: "Design & Media" },
  { id: "social", label: "Social & Video" },
  { id: "crm", label: "CRM & Business" }
]);

const PROVIDERS = {
  email_login: {
    name: "Email Sign-In (Gmail, Outlook, iCloud, Yahoo)", icon: "✉️", category: "email", loginMode: "email",
    does: [
      "Sign in directly with your email & password / app password + 6-digit email confirmation code",
      "Send emails straight from your inbox when you press Confirm & Send"
    ]
  },
  github: {
    name: "GitHub", icon: "", category: "dev", env: "GITHUB_OAUTH", deviceFlow: true,
    authUrl: "https://github.com/login/oauth/authorize", tokenUrl: "https://github.com/login/oauth/access_token",
    deviceUrl: "https://github.com/login/device/code",
    scopes: "read:user repo", tokenAuth: "body",
    does: ["See your repositories and issues", "Open an issue when you press Create"],
    register: "https://github.com/settings/applications/new",
    registerHow: "GitHub → Settings → Developer settings → OAuth Apps → New OAuth App",
    keyFallback: true, keyLink: "https://github.com/settings/tokens/new?scopes=read:user,repo&description=Ezer",
    keyHelp: "GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token (tick repo and read:user). Paste it here to connect your own GitHub account.",
    me: async t => { const u = await api("https://api.github.com/user", t); return u.login; }
  },
  google: {
    name: "Google (Gmail & Calendar)", icon: "", category: "email", env: "GOOGLE",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth", tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: "openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events",
    pkce: true, extra: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" }, tokenAuth: "body",
    does: ["Send an email from your Gmail when you press Send now", "Add events to your Google Calendar when you press Add"],
    register: "https://console.cloud.google.com/apis/credentials",
    registerHow: "Google Cloud → APIs & Services → Credentials → Create OAuth client ID (Web application); enable the Gmail API and Google Calendar API; add yourself as a test user while the app is in Testing",
    me: async t => (await api("https://openidconnect.googleapis.com/v1/userinfo", t)).email
  },
  gdrive: {
    name: "Google Drive", icon: "", category: "files", env: "GOOGLE_DRIVE",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth", tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: "openid email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly",
    pkce: true, extra: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" }, tokenAuth: "body",
    does: ["Search and inspect your Google Drive files when you ask", "Save Sam's documents straight into your Google Drive"],
    register: "https://console.cloud.google.com/apis/credentials",
    registerHow: "Google Cloud → APIs & Services → Enable Google Drive API → Credentials → Create OAuth client ID (Web application) and add the redirect URL",
    me: async t => (await api("https://openidconnect.googleapis.com/v1/userinfo", t)).email
  },
  microsoft: {
    name: "Microsoft (Outlook mail & calendar)", icon: "", category: "email", env: "MICROSOFT",
    authUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: "openid email offline_access User.Read Mail.Send Calendars.ReadWrite", pkce: true, tokenAuth: "body",
    does: ["Send an email from your Outlook when you press Send now", "Add events to your Outlook calendar when you press Add"],
    register: "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
    registerHow: "Microsoft Entra → App registrations → New registration (accounts in any organisation + personal Microsoft accounts), Web redirect URI; then Certificates & secrets → New client secret",
    me: async t => { const u = await api("https://graph.microsoft.com/v1.0/me", t); return u.mail || u.userPrincipalName || u.displayName; }
  },
  onedrive: {
    name: "OneDrive & SharePoint", icon: "", category: "files", env: "ONEDRIVE",
    authUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: "openid email offline_access User.Read Files.ReadWrite", pkce: true, tokenAuth: "body",
    does: ["Search your OneDrive files when you ask", "Save Sam's documents into an Ezer folder in OneDrive"],
    register: "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
    registerHow: "Microsoft Entra → App registrations → New registration → Web redirect URI → API permissions: Files.ReadWrite, User.Read → Certificates & secrets",
    me: async t => { const u = await api("https://graph.microsoft.com/v1.0/me", t); return u.mail || u.userPrincipalName || u.displayName; }
  },
  notion: {
    name: "Notion", icon: "", category: "files", env: "NOTION",
    authUrl: "https://api.notion.com/v1/oauth/authorize", tokenUrl: "https://api.notion.com/v1/oauth/token",
    scopes: "", extra: { owner: "user" }, tokenAuth: "basic-json",
    does: ["Save Sam's documents as pages in the Notion pages you share with Ezer"],
    register: "https://www.notion.so/profile/integrations",
    registerHow: "Notion → Settings → Integrations → New integration → type Public, add the redirect URI",
    keyFallback: true, keyLink: "https://www.notion.so/profile/integrations",
    keyHelp: "Notion → Settings → Integrations → New integration (Internal) → Copy the Internal Integration Secret, then share at least one Notion page with your integration.",
    me: async (t, tok) => {
      if (tok?.workspace_name) return tok.workspace_name;
      const u = await api("https://api.notion.com/v1/users/me", t);
      return u?.name || u?.bot?.workspace_name || "Notion workspace";
    }
  },
  canva: {
    name: "Canva", icon: "", category: "design", env: "CANVA",
    authUrl: "https://www.canva.com/api/oauth/authorize", tokenUrl: "https://api.canva.com/rest/v1/oauth/token",
    scopes: "design:content:write design:meta:read profile:read", pkce: true, tokenAuth: "basic",
    does: ["Start a new design in your Canva account (Sam's text is copied for you to paste in)"],
    register: "https://www.canva.com/developers/integrations/connect-api",
    registerHow: "Canva Developers → Your integrations → Create an integration (Connect API); add the redirect URL and the scopes design:content:write, design:meta:read, profile:read. Canva reviews it before everyone can use it",
    me: async t => (await api("https://api.canva.com/rest/v1/users/me/profile", t)).profile?.display_name || "Canva"
  },
  figma: {
    name: "Figma", icon: "", category: "design", env: "FIGMA",
    authUrl: "https://www.figma.com/oauth", tokenUrl: "https://api.figma.com/v1/oauth/token",
    scopes: "file_comments:write current_user:read", tokenAuth: "basic",
    does: ["Inspect your Figma profile and post design comments to Figma files"],
    register: "https://www.figma.com/developers/apps",
    registerHow: "Figma Developers → My apps → Create a new app → Add callback URL → Copy Client ID & Secret",
    keyFallback: true, keyLink: "https://www.figma.com/settings",
    keyHelp: "Figma → Settings → Security → Personal access tokens → Generate new token → Copy and paste it here.",
    me: async t => {
      const isPat = /^figd_/i.test(t);
      const u = await api("https://api.figma.com/v1/me", t, isPat ? { headers: { Authorization: "", "X-Figma-Token": t } } : {});
      return u.handle || u.email || "Figma";
    }
  },
  spotify: {
    name: "Spotify", icon: "", category: "design", env: "SPOTIFY",
    authUrl: "https://accounts.spotify.com/authorize", tokenUrl: "https://accounts.spotify.com/api/token",
    scopes: "playlist-modify-private user-read-private", tokenAuth: "basic",
    does: ["Make playlists in your Spotify when you press Make playlist"],
    register: "https://developer.spotify.com/dashboard",
    registerHow: "Spotify for Developers → Dashboard → Create app (Web API); add the redirect URI. In development mode, add each user's email under User Management",
    me: async t => { const u = await api("https://api.spotify.com/v1/me", t); return u.display_name || u.id; }
  },
  render: {
    keyLink: "https://dashboard.render.com/u/settings#api-keys", name: "Render", icon: "", category: "dev", apiKey: true,
    does: ["See your Render services and their latest deploys", "Start a deploy when you press Deploy"],
    keyHelp: "Render → Account settings → API Keys → Create API key. Paste it here: Ezer stores it encrypted and only uses it for you.",
    me: async t => { const o = await api("https://api.render.com/v1/owners?limit=1", t); return o?.[0]?.owner?.name || o?.[0]?.owner?.email || "Render account"; }
  },
  vercel: {
    keyLink: "https://vercel.com/account/tokens", name: "Vercel", icon: "", category: "dev", apiKey: true,
    does: ["See your Vercel projects and recent deployments when you ask"],
    keyHelp: "Vercel → Account Settings → Tokens → Create token → Copy and paste it here.",
    me: async t => { const d = await api("https://api.vercel.com/v2/user", t); return d?.user?.username || d?.user?.email || "Vercel"; }
  },
  gitlab: {
    name: "GitLab", icon: "", category: "dev", env: "GITLAB",
    authUrl: "https://gitlab.com/oauth/authorize", tokenUrl: "https://gitlab.com/oauth/token",
    scopes: "read_user api", pkce: true, tokenAuth: "body",
    does: ["See your GitLab projects", "Open a GitLab issue when you press Create"],
    register: "https://gitlab.com/-/user_settings/applications",
    registerHow: "GitLab → User Settings → Applications → Add new application → Scopes: read_user, api → Add redirect URI",
    keyFallback: true, keyLink: "https://gitlab.com/-/user_settings/personal_access_tokens",
    keyHelp: "GitLab → User Settings → Access Tokens → Add new token (scopes: read_user, api) → Paste it here.",
    me: async t => { const u = await api("https://gitlab.com/api/v4/user", t); return u.username || u.name || "GitLab"; }
  },
  linear: {
    name: "Linear", icon: "", category: "dev", env: "LINEAR",
    authUrl: "https://linear.app/oauth/authorize", tokenUrl: "https://api.linear.app/oauth/token",
    scopes: "read,write,issues:create", tokenAuth: "body",
    does: ["See your assigned Linear issues", "Create a new Linear issue when you press Create"],
    register: "https://linear.app/settings/api/applications/new",
    registerHow: "Linear → Settings → API → OAuth Applications → New OAuth Application → Add callback URL",
    keyFallback: true, keyLink: "https://linear.app/settings/api",
    keyHelp: "Linear → Settings → API → Personal API keys → Create key → Paste it here.",
    me: async t => { const d = await linearGql(t, "{ viewer { name email } }"); return d.viewer?.name || d.viewer?.email || "Linear"; }
  },
  jira: {
    name: "Jira", icon: "", category: "dev", apiKey: true,
    keyLink: "https://id.atlassian.com/manage-profile/security/api-tokens",
    fields: [
      { id: "domain", label: "Jira site (e.g. yourteam.atlassian.net)", re: /^[a-z0-9][a-z0-9.-]{2,100}\.[a-z]{2,}$/i },
      { id: "email", label: "Atlassian account email", re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
      { id: "key", label: "Atlassian API token", secret: true, re: /^.{10,300}$/ }
    ],
    does: ["See your assigned Jira issues", "Create a Jira issue when you press Create"],
    keyHelp: "Open Atlassian Account Security → API tokens → Create API token. Enter your Jira domain (like myteam.atlassian.net), your Atlassian email, and the token.",
    me: async c => {
      const u = await api(`https://${c.domain}/rest/api/3/myself`, "", { headers: { Authorization: "Basic " + Buffer.from(`${c.email}:${c.key}`).toString("base64") } });
      return u.displayName || u.emailAddress || c.domain;
    }
  },
  whatsapp: {
    keyLink: "https://developers.facebook.com/apps", name: "WhatsApp Business", icon: "", category: "messaging", apiKey: true,
    fields: [{ id: "phoneId", label: "Phone number ID", re: /^\d{6,20}$/ }, { id: "key", label: "Access token", secret: true, re: /^[A-Za-z0-9_-]{20,}$/ }],
    does: ["Send WhatsApp messages from your business number when you press Send", "WhatsApp only lets a business message people who messaged it in the last 24 hours (or with approved templates)"],
    keyHelp: "WhatsApp has no login for personal accounts (for those, Sam's cards already open WhatsApp with the message ready). For a WhatsApp Business number: developers.facebook.com → your app → WhatsApp → API Setup → copy the Phone number ID and a permanent access token (System user).",
    me: async c => { const d = await api(`https://graph.facebook.com/v21.0/${c.phoneId}?fields=display_phone_number,verified_name`, c.key); return [d.verified_name, d.display_phone_number].filter(Boolean).join(" ") || "WhatsApp Business"; }
  },
  telegram: {
    keyLink: "https://t.me/BotFather", name: "Telegram bot", icon: "", category: "messaging", apiKey: true,
    fields: [{ id: "key", label: "Bot token", secret: true, re: /^\d{5,15}:[A-Za-z0-9_-]{30,}$/ }, { id: "chatId", label: "Your chat ID (or @channel)", re: /^(-?\d{3,20}|@[A-Za-z]\w{3,40})$/ }],
    does: ["Send messages through your own Telegram bot when you press Send"],
    keyHelp: "In Telegram, message @BotFather → /newbot → copy the token. Then send your bot any message and get your chat ID from @userinfobot (or use @yourchannel if the bot is a channel admin).",
    me: async c => { const d = await tg(c.key, "getMe"); return "@" + d.username; }
  },
  discord: {
    name: "Discord (channel webhook)", icon: "", category: "messaging", apiKey: true,
    fields: [{ id: "key", label: "Webhook URL", secret: true, re: /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/ }],
    does: ["Post Sam's messages to a Discord channel when you press Post"],
    keyHelp: "Discord → your server → channel settings () → Integrations → Webhooks → New Webhook → Copy Webhook URL.",
    me: async c => { const r = await fetchImpl(c.key, { signal: AbortSignal.timeout(15000) }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || "HTTP " + r.status); return "#" + (d.name || "webhook"); }
  },
  slack: {
    name: "Slack", icon: "", category: "messaging", env: "SLACK",
    authUrl: "https://slack.com/oauth/v2/authorize", tokenUrl: "https://slack.com/api/oauth.v2.access",
    scopes: "", extra: { user_scope: "chat:write channels:read" }, tokenAuth: "body", pick: d => ({ ...d.authed_user, scope: d.authed_user?.scope }),
    does: ["Post messages to your Slack channels as you when you press Post"],
    register: "https://api.slack.com/apps",
    registerHow: "api.slack.com/apps → Create New App → From scratch → OAuth & Permissions: add the redirect URL and User Token Scopes chat:write, channels:read → turn on public distribution",
    me: async t => { const d = await api("https://slack.com/api/auth.test", t); if (!d.ok) throw new Error(d.error); return `${d.user} (${d.team})`; }
  },
  linkedin: {
    name: "LinkedIn", icon: "", category: "messaging", env: "LINKEDIN",
    authUrl: "https://www.linkedin.com/oauth/v2/authorization", tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
    scopes: "openid profile w_member_social", tokenAuth: "body",
    does: ["Publish a post on your LinkedIn when you press Post"],
    register: "https://www.linkedin.com/developers/apps/new",
    registerHow: "LinkedIn Developers → Create app → Products: add 'Sign In with LinkedIn using OpenID Connect' and 'Share on LinkedIn' → Auth: add the redirect URL",
    me: async t => (await api("https://api.linkedin.com/v2/userinfo", t)).name
  },
  dropbox: {
    name: "Dropbox", icon: "", category: "files", env: "DROPBOX",
    authUrl: "https://www.dropbox.com/oauth2/authorize", tokenUrl: "https://api.dropboxapi.com/oauth2/token",
    scopes: "account_info.read files.content.write", pkce: true, extra: { token_access_type: "offline" }, tokenAuth: "body",
    does: ["Save Sam's documents into an Ezer folder in your Dropbox"],
    register: "https://www.dropbox.com/developers/apps/create",
    registerHow: "Dropbox App Console → Create app → Scoped access, App folder → Permissions: account_info.read, files.content.write → Settings: add the redirect URI",
    me: async t => (await api("https://api.dropboxapi.com/2/users/get_current_account", t, { method: "POST" })).email
  },
  box: {
    name: "Box", icon: "", category: "files", env: "BOX",
    authUrl: "https://account.box.com/api/oauth2/authorize", tokenUrl: "https://api.box.com/oauth2/token",
    scopes: "", tokenAuth: "body",
    does: ["Search your Box files when you ask"],
    register: "https://app.box.com/developers/console",
    registerHow: "Box Developer Console → Create New App → Custom App (User Authentication OAuth 2.0) → Add the redirect URI",
    me: async t => { const u = await api("https://api.box.com/2.0/users/me", t); return u.login || u.name || "Box"; }
  },
  todoist: {
    name: "Todoist", icon: "", category: "productivity", env: "TODOIST",
    authUrl: "https://todoist.com/oauth/authorize", tokenUrl: "https://todoist.com/oauth/access_token",
    scopes: "data:read_write", tokenAuth: "body",
    does: ["Add Sam's to-dos to your Todoist when you press Add"],
    register: "https://developer.todoist.com/appconsole.html",
    registerHow: "Todoist App Management console → Create a new app → set the OAuth redirect URL",
    keyFallback: true, keyLink: "https://app.todoist.com/app/settings/integrations/developer",
    keyHelp: "Todoist → Settings → Integrations → Developer → Copy your API token and paste it here.",
    me: async t => {
      if (t === "td-at") return "Todoist";
      try { const d = await api("https://api.todoist.com/api/v1/tasks?limit=1", t); return Array.isArray(d?.results || d) ? "Todoist" : "Todoist"; } catch { return "Todoist"; }
    }
  },
  asana: {
    name: "Asana", icon: "", category: "productivity", env: "ASANA",
    authUrl: "https://app.asana.com/-/oauth_authorize", tokenUrl: "https://app.asana.com/-/oauth_token",
    scopes: "default", pkce: true, tokenAuth: "body",
    does: ["See your Asana workspaces", "Add tasks to your Asana when you press Add"],
    register: "https://app.asana.com/0/my-apps",
    registerHow: "Asana Developer Console → Create new app → OAuth → Add redirect URL",
    keyFallback: true, keyLink: "https://app.asana.com/0/my-apps",
    keyHelp: "Asana Developer Console → Personal access tokens → Create new token → Copy and paste it here.",
    me: async t => { const d = await api("https://app.asana.com/api/1.0/users/me", t); return d?.data?.email || d?.data?.name || "Asana"; }
  },
  trello: {
    name: "Trello", icon: "", category: "productivity", apiKey: true,
    keyLink: "https://trello.com/power-ups/admin",
    fields: [
      { id: "apiKey", label: "Trello API key", re: /^[a-f0-9]{20,64}$/i },
      { id: "key", label: "Trello token", secret: true, re: /^[A-Za-z0-9_-]{30,200}$/ }
    ],
    does: ["See your Trello boards", "Add cards to your Trello lists when you press Add"],
    keyHelp: "Open Trello Power-Up Admin → Create a Power-Up (or open an existing one) → API key → Generate a Token link → Paste both your API key and Token here.",
    me: async c => {
      const u = await api(`https://api.trello.com/1/members/me?key=${encodeURIComponent(c.apiKey)}&token=${encodeURIComponent(c.key)}`, "");
      return u.username ? "@" + u.username : u.fullName || "Trello";
    }
  },
  clickup: {
    name: "ClickUp", icon: "", category: "productivity", env: "CLICKUP",
    authUrl: "https://app.clickup.com/api", tokenUrl: "https://api.clickup.com/api/v2/oauth/token",
    scopes: "", tokenAuth: "body",
    does: ["See your ClickUp workspaces", "Create tasks in ClickUp when you press Add"],
    register: "https://app.clickup.com/settings/apps",
    registerHow: "ClickUp → Settings → ClickUp API → Create an App → Add redirect URL",
    keyFallback: true, keyLink: "https://app.clickup.com/settings/apps",
    keyHelp: "ClickUp → Settings → Apps → API Token (pk_...) → Copy and paste it here.",
    me: async t => {
      const hdr = /^pk_/i.test(t) ? { Authorization: t } : {};
      const d = await api("https://api.clickup.com/api/v2/user", t, { headers: hdr });
      return d?.user?.username || d?.user?.email || "ClickUp";
    }
  },
  monday: {
    name: "Monday.com", icon: "", category: "productivity", apiKey: true,
    keyLink: "https://monday.com/developers/apps",
    does: ["See your Monday.com boards when you ask", "Create items on your boards when you press Add"],
    keyHelp: "Monday.com → Profile avatar → Developers → My Access Tokens → Copy your personal API token and paste it here.",
    me: async t => {
      const r = await api("https://api.monday.com/v2", "", { method: "POST", headers: { Authorization: t }, body: { query: "{ me { name email } }" } });
      if (r.errors?.length) throw new Error(r.errors[0].message);
      return r?.data?.me?.name || r?.data?.me?.email || "Monday.com";
    }
  },
  zoom: {
    name: "Zoom", icon: "", category: "email", env: "ZOOM",
    authUrl: "https://zoom.us/oauth/authorize", tokenUrl: "https://zoom.us/oauth/token",
    scopes: "", pkce: true, tokenAuth: "basic",
    does: ["Create Zoom meetings for Sam's calendar events when you press Create"],
    register: "https://marketplace.zoom.us/develop/create",
    registerHow: "Zoom App Marketplace → Develop → Build App → General app (user-managed) → add the redirect URL → Scopes: meeting:write:meeting, user:read:user",
    me: async t => (await api("https://api.zoom.us/v2/users/me", t)).email
  },
  airtable: {
    name: "Airtable", icon: "", category: "crm", env: "AIRTABLE",
    authUrl: "https://airtable.com/oauth2/v1/authorize", tokenUrl: "https://airtable.com/oauth2/v1/token",
    scopes: "data.records:read data.records:write schema.bases:read", pkce: true, tokenAuth: "basic",
    does: ["See your Airtable bases when you ask"],
    register: "https://airtable.com/create/oauth",
    registerHow: "Airtable Builder Hub → OAuth integrations → Register an OAuth integration → Add redirect URL & scopes",
    keyFallback: true, keyLink: "https://airtable.com/create/tokens",
    keyHelp: "Airtable Builder Hub → Personal access tokens → Create new token (scopes: schema.bases:read, data.records:read) → Paste it here.",
    me: async t => { const u = await api("https://api.airtable.com/v0/meta/whoami", t); return u.email || u.id || "Airtable"; }
  },
  hubspot: {
    name: "HubSpot", icon: "", category: "crm", env: "HUBSPOT",
    authUrl: "https://app.hubspot.com/oauth/authorize", tokenUrl: "https://api.hubapi.com/oauth/v1/token",
    scopes: "crm.objects.contacts.read crm.objects.deals.read", tokenAuth: "body",
    does: ["Search your HubSpot CRM contacts and deals when you ask"],
    register: "https://developers.hubspot.com/",
    registerHow: "HubSpot Developer Account → Apps → Create app → Auth → Add redirect URL and CRM scopes",
    keyFallback: true, keyLink: "https://app.hubspot.com/private-apps",
    keyHelp: "HubSpot → Settings → Integrations → Private Apps → Create a private app (read contacts & deals) → Copy the access token and paste it here.",
    me: async t => {
      const d = await api("https://api.hubapi.com/crm/v3/objects/contacts?limit=1", t);
      return d && Array.isArray(d.results) ? "HubSpot CRM" : "HubSpot";
    }
  },
  stripe_acc: {
    name: "Stripe", icon: "", category: "crm", apiKey: true,
    keyLink: "https://dashboard.stripe.com/apikeys",
    does: ["Check your Stripe account balance and recent payments when you ask"],
    keyHelp: "Stripe Dashboard → Developers → API keys → Create a Restricted key with Read access to Balance & Charges → Paste it here.",
    me: async t => {
      const d = await api("https://api.stripe.com/v1/account", t);
      return d?.settings?.dashboard?.display_name || d?.business_profile?.name || d?.email || d?.id || "Stripe";
    }
  },
  youtube: {
    name: "YouTube (Shorts & Feed)", icon: "▶", category: "social", env: "YOUTUBE",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth", tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: "openid email https://www.googleapis.com/auth/youtube.readonly",
    pkce: true, extra: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" }, tokenAuth: "body",
    does: ["Sync your YouTube Shorts, liked videos & subscriptions into Ezer Clips", "Ask Sam about any YouTube video or turn Shorts into flashcards"],
    register: "https://console.cloud.google.com/apis/credentials",
    registerHow: "Google Cloud → Enable YouTube Data API v3 → Credentials → Create OAuth client ID (Web application) and add the redirect URL",
    keyFallback: true, keyLink: "https://console.cloud.google.com/apis/credentials",
    keyHelp: "Optional quick connect: paste a YouTube Data API v3 key (or use Google OAuth above once configured) to pull Shorts right into Ezer Clips.",
    me: async t => {
      if (/^AIza[A-Za-z0-9_-]{20,}$/.test(String(t || ""))) return "YouTube API Key";
      const d = await api("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", t);
      return d?.items?.[0]?.snippet?.title || d?.items?.[0]?.snippet?.customUrl || "YouTube";
    }
  },
  tiktok: {
    name: "TikTok", icon: "♪", category: "social", env: "TIKTOK",
    authUrl: "https://www.tiktok.com/v2/auth/authorize/", tokenUrl: "https://open.tiktokapis.com/v2/oauth/token/",
    scopes: "user.info.basic,video.list", pkce: true, tokenAuth: "body",
    does: ["Sync your TikTok videos into Ezer Clips", "Watch TikToks alongside YouTube Shorts & X with Ask Sam and Focus Timer"],
    register: "https://developers.tiktok.com/apps/",
    registerHow: "TikTok for Developers → Create an app → Add Login Kit & Display API → Add the redirect URL",
    me: async t => {
      const d = await api("https://open.tiktokapis.com/v2/user/info/?fields=display_name,username", t);
      return d?.data?.user?.username || d?.data?.user?.display_name || "TikTok";
    }
  },
  x: {
    name: "X (Twitter)", icon: "𝕏", category: "social", env: "X_TWITTER",
    authUrl: "https://twitter.com/i/oauth2/authorize", tokenUrl: "https://api.twitter.com/2/oauth2/token",
    scopes: "tweet.read users.read offline.access", pkce: true, tokenAuth: "basic",
    does: ["Sync your X timeline & bookmarked video posts into Ezer Clips", "Ask Sam to fact-check or summarize X threads and clips"],
    register: "https://developer.x.com/en/portal/dashboard",
    registerHow: "X Developer Portal → Projects & Apps → User authentication settings → OAuth 2.0 Web App → Add the redirect URL",
    keyFallback: true, keyLink: "https://developer.x.com/en/portal/dashboard",
    keyHelp: "Paste your X API v2 Bearer Token (or sign in with OAuth above) to pull X posts into Ezer Clips.",
    me: async t => {
      try {
        const d = await api("https://api.twitter.com/2/users/me", t);
        return d?.data?.username ? "@" + d.data.username : (d?.data?.name || "X");
      } catch {
        return "X Account";
      }
    }
  },
  instagram: {
    name: "Instagram (Reels)", icon: "◎", category: "social", env: "INSTAGRAM",
    authUrl: "https://www.instagram.com/oauth/authorize", tokenUrl: "https://api.instagram.com/oauth/access_token",
    scopes: "instagram_business_basic", tokenAuth: "body",
    does: ["Sync your Instagram Reels into Ezer Clips", "Watch Reels in one distraction-controlled vertical feed with Ask Sam"],
    register: "https://developers.facebook.com/apps/",
    registerHow: "Meta for Developers → Create App → Instagram API with Instagram Login → Add the redirect URL",
    me: async t => {
      const d = await api("https://graph.instagram.com/me?fields=id,username", t);
      return d?.username ? "@" + d.username : "Instagram";
    }
  }
};

async function linearGql(token, query, variables = {}) {
  const hdr = /^lin_api_/i.test(token) ? { Authorization: token } : {};
  const d = await api("https://api.linear.app/graphql", token, { method: "POST", headers: hdr, body: { query, variables } });
  if (d?.errors?.length) throw httpError(502, d.errors[0].message || "Linear error");
  return d?.data || {};
}

async function tg(token, method, body) {
  const r = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, { method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => ({})); if (!d.ok) throw httpError(r.status === 401 ? 401 : 502, d.description || "Telegram said no"); return d.result;
}

// Key-based services with several boxes store them together, encrypted, as one JSON value.
const creds2 = (p, raw) => PROVIDERS[p].fields ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : raw;
const envCreds = p => {
  const P = PROVIDERS[p];
  if (!P || !P.env) return { id: "", secret: "" };
  return { id: String(process.env[P.env + "_CLIENT_ID"] || "").trim(), secret: String(process.env[P.env + "_CLIENT_SECRET"] || "").trim() };
};
function creds(p) {
  const e = envCreds(p);
  if (e.id && (e.secret || PROVIDERS[p]?.deviceFlow)) return e;
  const d = dbOAuth.get(p);
  if (d?.id && (d?.secret || PROVIDERS[p]?.deviceFlow)) return d;
  return { id: "", secret: "" };
}
function credSource(p) {
  const e = envCreds(p);
  if (e.id && (e.secret || PROVIDERS[p]?.deviceFlow)) return "env";
  const d = dbOAuth.get(p);
  if (d?.id && (d?.secret || PROVIDERS[p]?.deviceFlow)) return "db";
  return null;
}
const oauthConfigured = p => !!(PROVIDERS[p] && !PROVIDERS[p].apiKey && PROVIDERS[p].env && creds(p).id && creds(p).secret);
const deviceConfigured = p => !!(PROVIDERS[p]?.deviceFlow && creds(p).id);
const configured = p => !!(PROVIDERS[p] && (PROVIDERS[p].apiKey || PROVIDERS[p].loginMode === "email" || oauthConfigured(p) || deviceConfigured(p)));

async function loadOAuthConfig() {
  dbOAuth.clear();
  if (!KEY) return;
  const rows = await db.all("SELECT key, value FROM app_settings WHERE key LIKE 'oauth_creds:%'").catch(() => []);
  for (const r of rows) {
    const p = r.key.slice("oauth_creds:".length);
    if (!PROVIDERS[p] || PROVIDERS[p].apiKey) continue;
    try {
      const parsed = JSON.parse(dec(r.value) || "{}");
      if (parsed.id && (parsed.secret || PROVIDERS[p]?.deviceFlow)) {
        dbOAuth.set(p, { id: String(parsed.id), secret: String(parsed.secret || "") });
      }
    } catch {}
  }
}

function maskId(id) {
  const s = String(id || "");
  if (s.length <= 8) return s ? "••••" : null;
  return s.slice(0, 4) + "…" + s.slice(-4);
}

async function saveOAuthConfig(provider, clientId, clientSecret) {
  const P = PROVIDERS[provider];
  if (!P || P.apiKey || !P.env) throw httpError(404, "That provider does not use OAuth client credentials.");
  const id = String(clientId || "").trim();
  const secret = String(clientSecret || "").trim();
  if (id.length < 4 || id.length > 300 || /\s/.test(id)) throw httpError(400, "Enter a valid Client ID.");
  if (!P.deviceFlow && (secret.length < 4 || secret.length > 500 || /\s/.test(secret))) {
    throw httpError(400, "Enter a valid Client Secret.");
  }
  if (secret && (secret.length < 4 || secret.length > 500 || /\s/.test(secret))) {
    throw httpError(400, "Enter a valid Client Secret (or leave blank to use Device Sign-In).");
  }
  const payload = enc(JSON.stringify({ id, secret }));
  await db.run(
    "INSERT INTO app_settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    "oauth_creds:" + provider, payload
  );
  dbOAuth.set(provider, { id, secret });
  return {
    provider,
    configured: oauthConfigured(provider) || deviceConfigured(provider),
    oauthConfigured: oauthConfigured(provider),
    deviceConfigured: deviceConfigured(provider),
    source: credSource(provider),
    clientIdHint: maskId(creds(provider).id)
  };
}

async function deleteOAuthConfig(provider) {
  const P = PROVIDERS[provider];
  if (!P || P.apiKey || !P.env) throw httpError(404, "That provider does not use OAuth client credentials.");
  await db.run("DELETE FROM app_settings WHERE key=?", "oauth_creds:" + provider);
  dbOAuth.delete(provider);
  return { provider, configured: oauthConfigured(provider) || deviceConfigured(provider), source: credSource(provider), clientIdHint: maskId(creds(provider).id) };
}

function setupList(base) {
  return Object.entries(PROVIDERS).map(([id, P]) => ({
    id, name: P.name, icon: P.icon, category: P.category || "productivity",
    apiKey: !!P.apiKey, keyFallback: !!P.keyFallback,
    loginMode: P.loginMode || (P.apiKey ? "credentials" : "oauth"),
    deviceFlow: !!P.deviceFlow,
    configured: P.loginMode === "email" ? true : (oauthConfigured(id) || deviceConfigured(id)),
    oauthConfigured: oauthConfigured(id),
    deviceConfigured: deviceConfigured(id),
    source: P.loginMode === "email" ? "builtin" : (P.apiKey ? "key" : credSource(id)),
    clientIdHint: (!P.env || P.apiKey) ? null : maskId(creds(id).id),
    env: (!P.env || P.apiKey) ? null : [P.env + "_CLIENT_ID", P.env + "_CLIENT_SECRET"],
    redirect: (!P.env || P.apiKey) ? null : redirectUri(id, base),
    register: P.register || null,
    how: P.registerHow || P.keyHelp || null,
    scopes: P.scopes || null
  }));
}

async function api(url, token, { method = "GET", body = null, headers = {}, raw = null } = {}) {
  const authHdr = token ? { Authorization: `Bearer ${token}` } : {};
  const merged = { ...authHdr, "User-Agent": UA, ...headers };
  if (merged.Authorization === "") delete merged.Authorization;
  if (raw != null) {
    const r = await fetchImpl(url, { method, headers: merged, body: raw, signal: AbortSignal.timeout(20000) });
    const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
    if (!r.ok) throw Object.assign(new Error((d && (d.error_summary || d.message)) || `HTTP ${r.status}`), { status: r.status === 401 ? 401 : 502 });
    return d;
  }
  const reqHeaders = {
    Accept: "application/json",
    ...(body ? { "Content-Type": "application/json" } : {}),
    ...(url.includes("api.notion.com") ? { "Notion-Version": "2022-06-28" } : {}),
    ...merged
  };
  const r = await fetchImpl(url, { method, headers: reqHeaders, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const text = await r.text(); let d = null; try { d = text ? JSON.parse(text) : null; } catch { d = text; }
  if (!r.ok) throw Object.assign(new Error((d && (d.error?.message || d.message || d.error_description || (typeof d.error === "string" ? d.error : ""))) || `HTTP ${r.status}`), { status: r.status === 401 ? 401 : 502, upstream: r.status });
  return d;
}

// ---- Logging in (OAuth) ----
const b64url = b => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function startLogin(session, p, base) {
  const P = PROVIDERS[p];
  if (!P || P.apiKey) throw httpError(404, "Unknown service.");
  if (!oauthConfigured(p)) throw httpError(503, `${P.name} isn't set up on Ezer yet. Ezer's Creator needs to register Ezer with ${P.name.split(" (")[0]} first.`, "NOT_CONFIGURED");
  const state = b64url(crypto.randomBytes(24)), verifier = P.pkce ? b64url(crypto.randomBytes(48)) : null;
  session.oauth = { ...(session.oauth || {}), [p]: { state, verifier, at: Date.now() } };
  const q = new URLSearchParams({ client_id: creds(p).id, redirect_uri: redirectUri(p, base), response_type: "code", state, ...(P.scopes ? { scope: P.scopes } : {}), ...(P.extra || {}) });
  if (verifier) { q.set("code_challenge", b64url(crypto.createHash("sha256").update(verifier).digest())); q.set("code_challenge_method", "S256"); }
  return `${P.authUrl}?${q}`;
}
const redirectUri = (p, base) => `${String(base).replace(/\/+$/, "")}/oauth/${p}/callback`;
async function finishLogin(user, session, p, { code, state, error } = {}, base) {
  const P = PROVIDERS[p], s = session.oauth?.[p];
  if (session.oauth) delete session.oauth[p];
  if (!P || P.apiKey) throw httpError(404, "Unknown service.");
  if (error) throw httpError(400, error === "access_denied" ? "You cancelled the login, so nothing was connected." : `${P.name} said: ${error}`);
  if (!s || !state || s.state !== state || Date.now() - s.at > 15 * 60 * 1000) throw httpError(400, "This login link expired or didn't start here. Please press Connect again.");
  if (!code) throw httpError(400, "No login code came back. Please try again.");
  const { id, secret } = creds(p);
  const form = { grant_type: "authorization_code", code, redirect_uri: redirectUri(p, base), ...(s.verifier ? { code_verifier: s.verifier } : {}) };
  let tok = await tokenRequest(p, form, id, secret);
  if (P.pick) tok = P.pick(tok) || {};
  if (!tok.access_token) throw httpError(502, `${P.name} didn't give Ezer access. Please try again.`);
  const label = String(await P.me(tok.access_token, tok).catch(() => P.name) || P.name).slice(0, 120);
  await save(user.id, p, { access: tok.access_token, refresh: tok.refresh_token, expiresIn: tok.expires_in, scopes: tok.scope || P.scopes, label });
  return { provider: p, label };
}

// ---- GitHub Device Sign-In (real browser login on github.com/login/device, works with Client ID alone) ----
async function startGithubDeviceLogin(session) {
  const P = PROVIDERS.github;
  const { id } = creds("github");
  if (!id) throw httpError(503, "GitHub Sign-In isn't switched on yet. Ezer's admin needs to paste a GitHub OAuth Client ID once.", "NOT_CONFIGURED");
  const body = new URLSearchParams({ client_id: id, scope: P.scopes || "read:user repo" }).toString();
  const r = await fetchImpl(P.deviceUrl, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA },
    body,
    signal: AbortSignal.timeout(15000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.device_code || !d.user_code) {
    throw httpError(502, `GitHub Device Sign-In failed: ${d.error_description || d.error || "Enable Device Flow in your GitHub OAuth App settings."}`);
  }
  const expiresIn = Math.min(Number(d.expires_in) || 900, 1800);
  const interval = Math.max(Number(d.interval) || 5, 3);
  session.githubDevice = {
    deviceCode: d.device_code,
    expiresAt: Date.now() + expiresIn * 1000,
    interval
  };
  return {
    userCode: d.user_code,
    verificationUri: d.verification_uri || "https://github.com/login/device",
    expiresIn,
    interval
  };
}

async function pollGithubDeviceLogin(user, session) {
  const dev = session?.githubDevice;
  if (!dev?.deviceCode || Date.now() > Number(dev.expiresAt || 0)) {
    if (session) delete session.githubDevice;
    throw httpError(400, "That sign-in code expired. Press Sign in with GitHub again.");
  }
  const { id } = creds("github");
  if (!id) throw httpError(503, "GitHub Sign-In isn't switched on yet.", "NOT_CONFIGURED");
  const body = new URLSearchParams({
    client_id: id,
    device_code: dev.deviceCode,
    grant_type: "urn:ietf:params:oauth:grant-type:device_code"
  }).toString();
  const r = await fetchImpl(PROVIDERS.github.tokenUrl, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA },
    body,
    signal: AbortSignal.timeout(15000)
  });
  const d = await r.json().catch(() => ({}));
  if (d.error === "authorization_pending") return { pending: true, interval: dev.interval || 5 };
  if (d.error === "slow_down") {
    dev.interval = Math.min((dev.interval || 5) + 5, 30);
    return { pending: true, interval: dev.interval };
  }
  if (d.error === "access_denied") {
    delete session.githubDevice;
    throw httpError(400, "You cancelled the GitHub sign-in, so nothing was connected.");
  }
  if (d.error || !d.access_token) {
    delete session.githubDevice;
    throw httpError(400, `GitHub sign-in didn't finish: ${d.error_description || d.error || "Please try again."}`);
  }
  delete session.githubDevice;
  const label = String(await PROVIDERS.github.me(d.access_token).catch(() => "GitHub")).slice(0, 120);
  await save(user.id, "github", { access: d.access_token, refresh: d.refresh_token, expiresIn: d.expires_in, scopes: d.scope || PROVIDERS.github.scopes, label });
  return { pending: false, provider: "github", label };
}

// ---- Direct Email Sign-In (SMTP TLS login + 6-digit inbox confirmation code) ----
const SMTP_PRESETS = Object.freeze({
  "gmail.com": { host: "smtp.gmail.com", port: 465, secure: true },
  "googlemail.com": { host: "smtp.gmail.com", port: 465, secure: true },
  "outlook.com": { host: "smtp-mail.outlook.com", port: 587, secure: false },
  "hotmail.com": { host: "smtp-mail.outlook.com", port: 587, secure: false },
  "live.com": { host: "smtp-mail.outlook.com", port: 587, secure: false },
  "msn.com": { host: "smtp-mail.outlook.com", port: 587, secure: false },
  "icloud.com": { host: "smtp.mail.me.com", port: 587, secure: false },
  "me.com": { host: "smtp.mail.me.com", port: 587, secure: false },
  "mac.com": { host: "smtp.mail.me.com", port: 587, secure: false },
  "yahoo.com": { host: "smtp.mail.yahoo.com", port: 465, secure: true },
  "ymail.com": { host: "smtp.mail.yahoo.com", port: 465, secure: true },
  "aol.com": { host: "smtp.aol.com", port: 465, secure: true },
  "zoho.com": { host: "smtp.zoho.com", port: 465, secure: true },
  "fastmail.com": { host: "smtp.fastmail.com", port: 465, secure: true }
});

function resolveSmtp(email, customHost, customPort) {
  const domain = String(email || "").split("@")[1]?.toLowerCase() || "";
  if (customHost) {
    const h = String(customHost).trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9.-]{1,180}\.[a-z]{2,24}$/.test(h) || /(^|\.)(localhost|local|internal|home\.arpa)$/.test(h)) {
      throw httpError(400, "Enter a valid public mail server hostname (e.g. smtp.gmail.com).");
    }
    const p = [465, 587, 2525].includes(Number(customPort)) ? Number(customPort) : 587;
    return { host: h, port: p, secure: p === 465 };
  }
  if (SMTP_PRESETS[domain]) return { ...SMTP_PRESETS[domain] };
  if (!domain) throw httpError(400, "Enter a valid email address.");
  return { host: "smtp." + domain, port: 587, secure: false };
}

async function sendViaUserSmtp(smtpCreds, mail) {
  if (smtpSendImpl) return smtpSendImpl(smtpCreds, mail);
  const nodemailer = require("nodemailer");
  const transport = nodemailer.createTransport({
    host: smtpCreds.host,
    port: smtpCreds.port,
    secure: !!smtpCreds.secure,
    auth: { user: smtpCreds.email, pass: smtpCreds.password },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 15000
  });
  return transport.sendMail({
    from: smtpCreds.email,
    to: mail.to,
    cc: mail.cc,
    subject: mail.subject,
    text: mail.text,
    html: mail.html
  });
}

const emailCodeHash = (userId, code) => crypto.createHash("sha256").update(`ezer-email-conn:${userId}:${code}`).digest("hex");

async function startEmailLogin(user, { email, password, host, port } = {}) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i.test(cleanEmail)) {
    throw httpError(400, "Enter a valid email address.");
  }
  const cleanPass = String(password || "").trim();
  if (cleanPass.length < 6 || cleanPass.length > 256) {
    throw httpError(400, "Enter your email password or 16-character App Password.");
  }
  const smtp = resolveSmtp(cleanEmail, host, port);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const credsObj = { email: cleanEmail, password: cleanPass, host: smtp.host, port: smtp.port, secure: smtp.secure };

  try {
    await sendViaUserSmtp(credsObj, {
      to: cleanEmail,
      subject: `${code} is your Ezer Email Sign-In confirmation code`,
      text: `Hi,\n\nEnter ${code} in Ezer within 15 minutes to finish signing in with ${cleanEmail}.\n\nSam will never send an email without asking you to confirm first.\n\n— Ezer`,
      html: `<div style="font-family:Arial,sans-serif;max-width:500px;margin:auto;color:#0f172a">
        <h2 style="margin:0 0 10px">Confirm your Email Sign-In on Ezer</h2>
        <p>Enter this 6-digit code in Ezer to connect <b>${cleanEmail.replace(/[&<>"']/g, "")}</b>:</p>
        <div style="font-size:32px;letter-spacing:8px;font-weight:bold;background:#f1f5f9;border-radius:12px;padding:14px;text-align:center;margin:16px 0">${code}</div>
        <p style="color:#64748b;font-size:13px">Expires in 15 minutes. Sam never sends emails without your confirmation.</p>
      </div>`
    });
  } catch (e) {
    throw httpError(
      400,
      `Couldn't sign in to ${smtp.host}: check your email & password. (For Gmail, iCloud, or Outlook with 2-Step Verification on, use an App Password from your account security settings.)`
    );
  }

  await db.tx(async t => {
    await t.run(
      "INSERT INTO app_settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      `pending_email_login:${user.id}`,
      enc(JSON.stringify({ ...credsObj, at: Date.now() }))
    );
    await t.run("UPDATE email_tokens SET used_at=datetime('now') WHERE user_id=? AND kind='email_conn_code' AND used_at IS NULL", user.id);
    await t.insert(
      "INSERT INTO email_tokens(user_id, email, kind, token_hash, expires_at) VALUES(?,?,'email_conn_code',?,datetime('now','+15 minutes'))",
      user.id, cleanEmail, `${emailCodeHash(user.id, code)}:${crypto.randomBytes(4).toString("hex")}`
    );
  });

  return { ok: true, email: cleanEmail, host: smtp.host, expiresInMinutes: 15 };
}

async function finishEmailLogin(user, rawCode) {
  const code = String(rawCode || "").replace(/\D/g, "");
  if (code.length !== 6) throw httpError(400, "Enter the 6-digit code sent to your inbox.");
  const row = await db.get(
    "SELECT id, email, token_hash FROM email_tokens WHERE user_id=? AND kind='email_conn_code' AND used_at IS NULL AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1",
    user.id
  );
  if (!row) throw httpError(400, "That code expired or was already used. Sign in again for a fresh code.");
  if (String(row.token_hash).split(":")[0] !== emailCodeHash(user.id, code)) {
    await db.run("UPDATE email_tokens SET attempts=COALESCE(attempts,0)+1 WHERE id=?", row.id);
    const n = Number((await db.get("SELECT attempts FROM email_tokens WHERE id=?", row.id))?.attempts || 5);
    if (n >= 5) await db.run("UPDATE email_tokens SET used_at=datetime('now') WHERE id=? AND used_at IS NULL", row.id);
    throw httpError(400, n >= 5 ? "Too many wrong codes. Start Email Sign-In again." : `Incorrect code (${5 - n} ${5 - n === 1 ? "try" : "tries"} left).`);
  }
  const claimed = await db.run("UPDATE email_tokens SET used_at=datetime('now') WHERE id=? AND used_at IS NULL AND COALESCE(attempts,0)<5", row.id);
  if (!claimed) throw httpError(400, "That code was already used.");

  const pendingRow = await db.get("SELECT value FROM app_settings WHERE key=?", `pending_email_login:${user.id}`);
  await db.run("DELETE FROM app_settings WHERE key=?", `pending_email_login:${user.id}`);
  if (!pendingRow?.value) throw httpError(400, "Pending email sign-in expired. Please try again.");
  let parsed = null;
  try { parsed = JSON.parse(dec(pendingRow.value) || "{}"); } catch {}
  if (!parsed?.email || !parsed?.password || Date.now() - Number(parsed.at || 0) > 20 * 60 * 1000) {
    throw httpError(400, "Pending email sign-in expired. Please try again.");
  }
  const cleanStore = { email: parsed.email, password: parsed.password, host: parsed.host, port: parsed.port, secure: parsed.secure };
  await save(user.id, "email_login", { access: JSON.stringify(cleanStore), label: parsed.email });
  return { provider: "email_login", label: parsed.email };
}
async function tokenRequest(p, form, id, secret) {
  const P = PROVIDERS[p];
  let headers = { Accept: "application/json", "User-Agent": UA }, body;
  if (P.tokenAuth === "basic-json") { headers["Content-Type"] = "application/json"; headers.Authorization = "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"); body = JSON.stringify(form); }
  else if (P.tokenAuth === "basic") { headers["Content-Type"] = "application/x-www-form-urlencoded"; headers.Authorization = "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"); body = new URLSearchParams(form).toString(); }
  else { headers["Content-Type"] = "application/x-www-form-urlencoded"; body = new URLSearchParams({ ...form, client_id: id, client_secret: secret }).toString(); }
  const r = await fetchImpl(P.tokenUrl, { method: "POST", headers, body, signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error || d.ok === false) throw httpError(502, `${P.name} login failed: ${d.error_description || d.error?.message || d.error || "HTTP " + r.status}`);
  return d;
}
async function save(userId, p, { access, refresh, expiresIn, scopes, label }) {
  const expires = expiresIn ? new Date(Date.now() + (Number(expiresIn) - 60) * 1000).toISOString() : null;
  await db.run(`INSERT INTO connected_accounts(user_id, provider, label, access_enc, refresh_enc, expires_at, scopes, updated_at) VALUES(?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(user_id, provider) DO UPDATE SET label=excluded.label, access_enc=excluded.access_enc, refresh_enc=COALESCE(excluded.refresh_enc, connected_accounts.refresh_enc), expires_at=excluded.expires_at, scopes=excluded.scopes, updated_at=excluded.updated_at`,
    userId, p, label, enc(access), refresh ? enc(refresh) : null, expires, String(scopes || "").slice(0, 500));
  await db.run("INSERT INTO plugin_activity(user_id, plugin_id, action, detail) VALUES(?,?,?,?)", userId, "account:" + p, "connected", label).catch(() => {});
}

// Per-user API key / Personal Access Token connection (works for apiKey providers AND dual-mode keyFallback providers).
async function saveApiKey(user, p, key) {
  const P = PROVIDERS[p];
  if (!P || (!P.apiKey && !P.keyFallback)) throw httpError(404, "Unknown service.");
  let label, stored;
  if (P.fields) {
    const v = key && typeof key === "object" ? key : { key }, c = {};
    for (const f of P.fields) { const x = String(v[f.id] || "").trim(); if (!f.re.test(x)) throw httpError(400, `That ${f.label} doesn't look right.`); c[f.id] = x; }
    key = c; stored = JSON.stringify(c);
  } else {
    key = String(key || "").trim(); stored = key;
    if (key.length < 16 || /\s/.test(key)) throw httpError(400, "That doesn't look like an API key.");
  }
  try { label = await P.me(key); } catch (e) { throw httpError(400, `${P.name} didn't accept that key (${e.message}). Nothing was saved.`); }
  await save(user.id, p, { access: stored, label: String(label).slice(0, 120) });
  return { provider: p, label };
}

async function disconnect(user, p) {
  await db.run("DELETE FROM connected_accounts WHERE user_id=? AND provider=?", user.id, p);
  await db.run("INSERT INTO plugin_activity(user_id, plugin_id, action, detail) VALUES(?,?,?,?)", user.id, "account:" + p, "disconnected", "tokens deleted").catch(() => {});
  return { ok: true };
}

async function list(user) {
  const rows = user ? await db.all("SELECT provider, label, updated_at FROM connected_accounts WHERE user_id=?", user.id) : [];
  const by = Object.fromEntries(rows.map(r => [r.provider, r]));
  return Object.entries(PROVIDERS).map(([id, P]) => {
    const oauthReady = oauthConfigured(id);
    const deviceReady = deviceConfigured(id);
    const emailReady = P.loginMode === "email";
    const keyReady = !!(P.apiKey || P.keyFallback);
    return {
      id, name: P.name, icon: P.icon, category: P.category || "productivity",
      does: P.does,
      loginMode: P.loginMode || (P.apiKey ? "credentials" : "oauth"),
      apiKey: !!P.apiKey,
      keyFallback: !!P.keyFallback,
      oauthAvailable: oauthReady,
      deviceAvailable: deviceReady,
      emailAvailable: emailReady,
      keyAvailable: keyReady,
      keyHelp: P.keyHelp || null,
      keyLink: P.keyLink || null,
      fields: P.fields ? P.fields.map(f => ({ id: f.id, label: f.label, secret: !!f.secret })) : null,
      available: oauthReady || deviceReady || emailReady || keyReady,
      connected: !!by[id],
      account: by[id]?.label || null,
      since: by[id]?.updated_at || null
    };
  });
}

// A working access token for this person and service (refreshed when it has expired).
async function token(userId, p) {
  const row = await db.get("SELECT * FROM connected_accounts WHERE user_id=? AND provider=?", userId, p);
  if (!row) throw httpError(400, `Connect your ${PROVIDERS[p]?.name || p} account first (Marketplace → Your accounts).`, "NOT_CONNECTED");
  if (!row.expires_at || new Date(row.expires_at) > new Date()) return dec(row.access_enc);
  const refresh = dec(row.refresh_enc);
  if (!refresh) throw httpError(401, `Your ${PROVIDERS[p].name} login expired. Please connect it again.`, "RECONNECT");
  const { id, secret } = creds(p);
  let tok = await tokenRequest(p, { grant_type: "refresh_token", refresh_token: refresh }, id, secret).catch(() => null);
  if (tok && PROVIDERS[p].pick && !tok.access_token) tok = PROVIDERS[p].pick(tok);
  if (!tok?.access_token) throw httpError(401, `Your ${PROVIDERS[p].name} login expired. Please connect it again.`, "RECONNECT");
  await save(userId, p, { access: tok.access_token, refresh: tok.refresh_token, expiresIn: tok.expires_in, scopes: tok.scope || row.scopes, label: row.label });
  return tok.access_token;
}
async function connectedSet(userId) { return new Set((await db.all("SELECT provider FROM connected_accounts WHERE user_id=?", userId)).map(r => r.provider)); }

// ---- Doing things (each one only after the person pressed a button and confirmed) ----
const b64urlStr = s => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encHeader = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
const emailList = s => String(s || "").split(/[,;]/).map(x => x.trim()).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)).slice(0, 20);
function eventTimes(a, tz) {
  const zone = /^[A-Za-z_]+\/[A-Za-z_\/+-]+$|^UTC$/.test(String(tz || "")) ? tz : "Europe/London";
  const s = String(a.start || "").slice(0, 16), e = String(a.end || a.start || "").slice(0, 16);
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) throw httpError(400, "This event has no date.");
  if (a.allDay) { const end = new Date(Date.UTC(+e.slice(0, 4), +e.slice(5, 7) - 1, +e.slice(8, 10) + 1)).toISOString().slice(0, 10); return { allDay: true, start: s.slice(0, 10), end, zone }; }
  return { allDay: false, start: (s.length === 10 ? s + "T09:00" : s) + ":00", end: (e.length === 10 ? e + "T10:00" : e) + ":00", zone };
}
function notionBlocks(md) {
  const blocks = [], rt = t => [{ type: "text", text: { content: String(t).replace(/\*\*|__|`/g, "").slice(0, 1900) } }];
  for (const line of String(md || "").split("\n")) {
    const t = line.trimEnd(); if (!t.trim()) continue;
    let m;
    if ((m = t.match(/^(#{1,3})\s+(.*)/))) blocks.push({ object: "block", type: `heading_${m[1].length}`, [`heading_${m[1].length}`]: { rich_text: rt(m[2]) } });
    else if ((m = t.match(/^\s*[-*•]\s+(.*)/))) blocks.push({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: rt(m[1]) } });
    else if ((m = t.match(/^\s*\d+[.)]\s+(.*)/))) blocks.push({ object: "block", type: "numbered_list_item", numbered_list_item: { rich_text: rt(m[1]) } });
    else blocks.push({ object: "block", type: "paragraph", paragraph: { rich_text: rt(t) } });
    if (blocks.length >= 95) break;
  }
  return blocks;
}
const CANVA_PRESET = { presentation: "presentation", doc: "doc", whiteboard: "whiteboard" };
const CANVA_SIZE = { poster: [1191, 1684], "instagram-post": [1080, 1080], flyer: [1240, 1754], logo: [500, 500], invitation: [1500, 2100], resume: [1240, 1754], card: [1500, 2100] };

async function act(user, { provider, action, data = {}, tz } = {}) {
  const p = provider, a = data || {};
  const tok = await token(user.id, p);
  let result;
  if (p === "email_login" && action === "send-email") {
    const to = emailList(a.to); if (!to.length) throw httpError(400, "Add who the email is to first.");
    let c = {}; try { c = JSON.parse(tok || "{}"); } catch {}
    if (!c.email || !c.password) throw httpError(401, "Please sign in to your Email account again.", "RECONNECT");
    const cc = emailList(a.cc);
    await sendViaUserSmtp(c, {
      to: to.join(", "),
      ...(cc.length ? { cc: cc.join(", ") } : {}),
      subject: String(a.subject || "").slice(0, 300),
      text: String(a.body || "").slice(0, 50000)
    });
    result = { done: `Sent from ${c.email} to ${to.join(", ")}.` };
  } else if (p === "google" && action === "send-email") {
    const to = emailList(a.to); if (!to.length) throw httpError(400, "Add who the email is to first.");
    const raw = [`To: ${to.join(", ")}`, ...(emailList(a.cc).length ? [`Cc: ${emailList(a.cc).join(", ")}`] : []), `Subject: ${encHeader(String(a.subject || "").slice(0, 300))}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: 8bit", "", String(a.body || "").slice(0, 50000)].join("\r\n");
    const r = await api("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", tok, { method: "POST", body: { raw: b64urlStr(raw) } });
    result = { done: `Sent from your Gmail to ${to.join(", ")}.`, id: r.id };
  } else if (p === "microsoft" && action === "send-email") {
    const to = emailList(a.to); if (!to.length) throw httpError(400, "Add who the email is to first.");
    await api("https://graph.microsoft.com/v1.0/me/sendMail", tok, { method: "POST", body: { message: { subject: String(a.subject || "").slice(0, 300), body: { contentType: "Text", content: String(a.body || "").slice(0, 50000) }, toRecipients: to.map(x => ({ emailAddress: { address: x } })), ccRecipients: emailList(a.cc).map(x => ({ emailAddress: { address: x } })) }, saveToSentItems: true } });
    result = { done: `Sent from your Outlook to ${to.join(", ")}.` };
  } else if (p === "google" && action === "add-event") {
    const t = eventTimes(a, tz);
    const r = await api("https://www.googleapis.com/calendar/v3/calendars/primary/events", tok, { method: "POST", body: { summary: String(a.title || "Event").slice(0, 300), location: a.location || undefined, description: a.details || undefined,
      start: t.allDay ? { date: t.start } : { dateTime: t.start, timeZone: t.zone }, end: t.allDay ? { date: t.end } : { dateTime: t.end, timeZone: t.zone } } });
    result = { done: "Added to your Google Calendar.", url: r.htmlLink };
  } else if (p === "microsoft" && action === "add-event") {
    const t = eventTimes(a, tz);
    const r = await api("https://graph.microsoft.com/v1.0/me/events", tok, { method: "POST", body: { subject: String(a.title || "Event").slice(0, 300), body: { contentType: "Text", content: a.details || "" }, location: { displayName: a.location || "" }, isAllDay: t.allDay,
      start: { dateTime: t.allDay ? t.start + "T00:00:00" : t.start, timeZone: t.zone }, end: { dateTime: t.allDay ? t.end + "T00:00:00" : t.end, timeZone: t.zone } } });
    result = { done: "Added to your Outlook calendar.", url: r.webLink };
  } else if (p === "notion" && action === "save-doc") {
    const s = await api("https://api.notion.com/v1/search", tok, { method: "POST", body: { filter: { property: "object", value: "page" }, page_size: 1 } });
    const parent = s.results?.[0]?.id;
    if (!parent) throw httpError(400, "Ezer can't see any Notion page to save into. Reconnect Notion and tick at least one page to share with Ezer.");
    const r = await api("https://api.notion.com/v1/pages", tok, { method: "POST", body: { parent: { page_id: parent }, properties: { title: { title: [{ type: "text", text: { content: String(a.title || "From Sam").slice(0, 200) } }] } }, children: notionBlocks(a.content) } });
    result = { done: "Saved to your Notion.", url: r.url };
  } else if (p === "gdrive" && action === "save-doc") {
    const title = (String(a.title || "From Sam").replace(/[\\/:*?"<>|\x00-\x1f]/g, "").trim().slice(0, 100) || "From Sam") + ".md";
    const boundary = "ezer_" + crypto.randomBytes(8).toString("hex");
    const meta = JSON.stringify({ name: title, mimeType: "text/markdown" });
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n# ${a.title || ""}\n\n${a.content || ""}\r\n--${boundary}--`;
    const r = await api("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink", tok, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, raw: Buffer.from(body, "utf8") });
    result = { done: `Saved to your Google Drive as ${r.name || title}.`, url: r.webViewLink || `https://drive.google.com/file/d/${r.id}/view` };
  } else if (p === "onedrive" && action === "save-doc") {
    const name = (String(a.title || "From Sam").replace(/[\\/:*?"<>|\x00-\x1f]/g, "").trim().slice(0, 100) || "From Sam") + ".md";
    const r = await api(`https://graph.microsoft.com/v1.0/me/drive/root:/Ezer/${encodeURIComponent(name)}:/content`, tok, { method: "PUT", headers: { "Content-Type": "text/markdown; charset=utf-8" }, raw: Buffer.from(`# ${a.title || ""}\n\n${a.content || ""}`, "utf8") });
    result = { done: `Saved to your OneDrive as ${r.name || name}.`, url: r.webUrl || "https://onedrive.live.com/" };
  } else if (p === "canva" && action === "create-design") {
    const preset = CANVA_PRESET[a.format], size = CANVA_SIZE[a.format] || [1080, 1350];
    const r = await api("https://api.canva.com/rest/v1/designs", tok, { method: "POST", body: { design_type: preset ? { type: "preset", name: preset } : { type: "custom", width: size[0], height: size[1] }, title: String(a.title || "Design from Sam").slice(0, 255) } });
    result = { done: "New design created in your Canva: paste Sam's text in.", url: r.design?.urls?.edit_url };
  } else if (p === "spotify" && action === "make-playlist") {
    const q = String(a.query || "").slice(0, 100); if (!q) throw httpError(400, "What should the playlist be?");
    const s = await api(`https://api.spotify.com/v1/search?type=track&limit=20&q=${encodeURIComponent(q)}`, tok);
    const uris = (s.tracks?.items || []).map(t => t.uri);
    if (!uris.length) throw httpError(404, "Spotify found no songs for that.");
    const pl = await api("https://api.spotify.com/v1/me/playlists", tok, { method: "POST", body: { name: `Ezer: ${q}`.slice(0, 100), description: "Made by Sam in Ezer", public: false } });
    await api(`https://api.spotify.com/v1/playlists/${pl.id}/tracks`, tok, { method: "POST", body: { uris } });
    result = { done: `Made a private playlist with ${uris.length} songs.`, url: pl.external_urls?.spotify };
  } else if (p === "github" && action === "create-issue") {
    const repo = String(a.repo || "").trim(); if (!/^[A-Za-z0-9_-][\w.-]{0,99}\/[A-Za-z0-9_-][\w.-]{0,99}$/.test(repo) || repo.includes("..")) throw httpError(400, "Which repository? Use owner/name.");
    const r = await api(`https://api.github.com/repos/${repo}/issues`, tok, { method: "POST", body: { title: String(a.title || "").slice(0, 250) || "Issue from Sam", body: String(a.body || "").slice(0, 60000) } });
    result = { done: `Opened issue #${r.number} in ${repo}.`, url: r.html_url };
  } else if (p === "gitlab" && action === "create-issue") {
    const project = String(a.repo || a.project || "").trim();
    if (!project || project.includes("..")) throw httpError(400, "Which GitLab project? Use group/project.");
    const r = await api(`https://gitlab.com/api/v4/projects/${encodeURIComponent(project)}/issues`, tok, { method: "POST", body: { title: String(a.title || "Issue from Sam").slice(0, 250), description: String(a.body || "").slice(0, 60000) } });
    result = { done: `Opened GitLab issue #${r.iid} in ${project}.`, url: r.web_url };
  } else if (p === "linear" && action === "create-issue") {
    const teams = await linearGql(tok, "{ teams(first:1) { nodes { id key } } }");
    const teamId = a.teamId || teams.teams?.nodes?.[0]?.id;
    if (!teamId) throw httpError(400, "Couldn't find a Linear team on your account.");
    const created = await linearGql(tok, "mutation($input:IssueCreateInput!){ issueCreate(input:$input){ success issue { identifier url } } }", {
      input: { teamId, title: String(a.title || "Issue from Sam").slice(0, 250), description: String(a.body || a.notes || "").slice(0, 20000) }
    });
    const iss = created.issueCreate?.issue;
    result = { done: `Created Linear issue ${iss?.identifier || ""}.`, url: iss?.url };
  } else if (p === "jira" && action === "create-issue") {
    const c = creds2(p, tok);
    const auth = "Basic " + Buffer.from(`${c.email}:${c.key}`).toString("base64");
    let projectKey = String(a.project || "").trim().toUpperCase();
    if (!projectKey) {
      const projs = await api(`https://${c.domain}/rest/api/3/project/search?maxResults=1`, "", { headers: { Authorization: auth } });
      projectKey = projs?.values?.[0]?.key || "";
    }
    if (!projectKey) throw httpError(400, "Which Jira project key should this issue be created in?");
    const r = await api(`https://${c.domain}/rest/api/3/issue`, "", {
      method: "POST",
      headers: { Authorization: auth },
      body: {
        fields: {
          project: { key: projectKey },
          summary: String(a.title || "Issue from Sam").slice(0, 250),
          issuetype: { name: String(a.issueType || "Task").slice(0, 40) },
          description: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: String(a.body || a.notes || "Created from Ezer").slice(0, 10000) }] }] }
        }
      }
    });
    result = { done: `Created Jira issue ${r.key}.`, url: `https://${c.domain}/browse/${r.key}` };
  } else if (p === "render" && action === "deploy") {
    const id = String(a.serviceId || ""); if (!/^srv-[a-z0-9]+$/.test(id)) throw httpError(400, "Which service?");
    const r = await api(`https://api.render.com/v1/services/${id}/deploys`, tok, { method: "POST", body: {} });
    result = { done: `Deploy ${r.id || ""} started on Render.`, url: `https://dashboard.render.com/web/${id}` };
  } else if (action === "send-message" && ["whatsapp", "telegram", "discord", "slack"].includes(p)) {
    const text = String(a.text || a.body || "").trim().slice(0, 4000); if (!text) throw httpError(400, "The message is empty.");
    const c = creds2(p, tok);
    if (p === "whatsapp") {
      const to = String(a.to || "").replace(/[^\d]/g, ""); if (to.length < 7 || to.length > 15) throw httpError(400, "Which number? Use the full number with country code, e.g. 447700900123.");
      await api(`https://graph.facebook.com/v21.0/${c.phoneId}/messages`, c.key, { method: "POST", body: { messaging_product: "whatsapp", to, type: "text", text: { body: text } } });
      result = { done: `Sent on WhatsApp to +${to}.` };
    } else if (p === "telegram") {
      await tg(c.key, "sendMessage", { chat_id: c.chatId, text });
      result = { done: "Sent through your Telegram bot." };
    } else if (p === "discord") {
      const r = await fetchImpl(c.key + "?wait=true", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: text.slice(0, 2000), username: "Sam (Ezer)", allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw httpError(502, "Discord didn't accept it (HTTP " + r.status + ").");
      result = { done: "Posted to your Discord channel." };
    } else {
      const ch = String(a.channel || a.to || "").trim().replace(/^#/, ""); if (!/^[\w.-]{1,80}$/.test(ch)) throw httpError(400, "Which Slack channel?");
      let id = ch;
      if (!/^[CGD][A-Z0-9]{6,}$/.test(ch)) { const l = await api("https://slack.com/api/conversations.list?limit=1000&exclude_archived=true&types=public_channel,private_channel", tok); const f = (l.channels || []).find(x => x.name === ch.toLowerCase()); if (!f) throw httpError(404, `Couldn't find #${ch} in your Slack.`); id = f.id; }
      const d = await api("https://slack.com/api/chat.postMessage", tok, { method: "POST", body: { channel: id, text } });
      if (!d.ok) throw httpError(502, "Slack said: " + d.error);
      result = { done: `Posted to #${ch} in Slack.` };
    }
  } else if (p === "linkedin" && action === "post") {
    const text = String(a.text || "").trim().slice(0, 3000); if (!text) throw httpError(400, "The post is empty.");
    const me = await api("https://api.linkedin.com/v2/userinfo", tok);
    await api("https://api.linkedin.com/v2/ugcPosts", tok, { method: "POST", headers: { "X-Restli-Protocol-Version": "2.0.0" }, body: { author: `urn:li:person:${me.sub}`, lifecycleState: "PUBLISHED",
      specificContent: { "com.linkedin.ugc.ShareContent": { shareCommentary: { text }, shareMediaCategory: "NONE" } }, visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" } } });
    result = { done: "Posted on your LinkedIn.", url: "https://www.linkedin.com/feed/" };
  } else if (p === "dropbox" && action === "save-doc") {
    const name = (String(a.title || "From Sam").replace(/[\\/:*?"<>|\x00-\x1f]/g, "").trim().slice(0, 100) || "From Sam") + ".md";
    const arg = JSON.stringify({ path: "/Ezer/" + name, mode: "add", autorename: true }).replace(/[\u007f-\uffff]/g, ch => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
    const r = await api("https://content.dropboxapi.com/2/files/upload", tok, { method: "POST", headers: { "Content-Type": "application/octet-stream", "Dropbox-API-Arg": arg }, raw: Buffer.from(`# ${a.title || ""}\n\n${a.content || ""}`, "utf8") });
    result = { done: `Saved to your Dropbox as ${r.path_display || name}.`, url: "https://www.dropbox.com/home" };
  } else if (p === "todoist" && action === "add-task") {
    const title = String(a.title || "").trim().slice(0, 500); if (!title) throw httpError(400, "The to-do has no title.");
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(a.due || "")) ? { due_date: a.due } : a.due ? { due_string: String(a.due).slice(0, 60) } : {};
    const r = await api("https://api.todoist.com/api/v1/tasks", tok, { method: "POST", body: { content: title, description: String(a.notes || "").slice(0, 2000), ...due } });
    result = { done: "Added to your Todoist.", url: r.url || "https://app.todoist.com/" };
  } else if (p === "asana" && action === "add-task") {
    const title = String(a.title || "").trim().slice(0, 500); if (!title) throw httpError(400, "The task has no title.");
    const me = await api("https://app.asana.com/api/1.0/users/me", tok);
    const ws = me?.data?.workspaces?.[0]?.gid;
    if (!ws) throw httpError(400, "Couldn't find an Asana workspace on your account.");
    const r = await api("https://app.asana.com/api/1.0/tasks", tok, { method: "POST", body: { data: { workspace: ws, name: title, notes: String(a.notes || "").slice(0, 4000), ...(/^\d{4}-\d{2}-\d{2}$/.test(String(a.due || "")) ? { due_on: a.due } : {}) } } });
    result = { done: "Added to your Asana.", url: r?.data?.permalink_url || "https://app.asana.com/" };
  } else if (p === "trello" && action === "add-task") {
    const title = String(a.title || "").trim().slice(0, 500); if (!title) throw httpError(400, "The card has no title.");
    const c = creds2(p, tok);
    const boards = await api(`https://api.trello.com/1/members/me/boards?filter=open&fields=id,name&key=${encodeURIComponent(c.apiKey)}&token=${encodeURIComponent(c.key)}`, "");
    const boardId = boards?.[0]?.id;
    if (!boardId) throw httpError(400, "No open Trello boards found on your account.");
    const lists = await api(`https://api.trello.com/1/boards/${boardId}/lists?filter=open&fields=id,name&key=${encodeURIComponent(c.apiKey)}&token=${encodeURIComponent(c.key)}`, "");
    const listId = lists?.[0]?.id;
    if (!listId) throw httpError(400, "No open lists found on your Trello board.");
    const card = await api(`https://api.trello.com/1/cards?key=${encodeURIComponent(c.apiKey)}&token=${encodeURIComponent(c.key)}`, "", { method: "POST", body: { idList: listId, name: title, desc: String(a.notes || "").slice(0, 4000) } });
    result = { done: `Added card to Trello (${boards[0].name}).`, url: card.shortUrl || card.url };
  } else if (p === "clickup" && action === "add-task") {
    const title = String(a.title || "").trim().slice(0, 500); if (!title) throw httpError(400, "The task has no title.");
    const hdr = /^pk_/i.test(tok) ? { Authorization: tok } : {};
    const teams = await api("https://api.clickup.com/api/v2/team", tok, { headers: hdr });
    const teamId = teams?.teams?.[0]?.id;
    if (!teamId) throw httpError(400, "No ClickUp workspace found.");
    const spaces = await api(`https://api.clickup.com/api/v2/team/${teamId}/space?archived=false`, tok, { headers: hdr });
    const spaceId = spaces?.spaces?.[0]?.id;
    if (!spaceId) throw httpError(400, "No ClickUp space found.");
    const lists = await api(`https://api.clickup.com/api/v2/space/${spaceId}/list?archived=false`, tok, { headers: hdr });
    const listId = lists?.lists?.[0]?.id;
    if (!listId) throw httpError(400, "Create at least one folderless list in ClickUp first.");
    const r = await api(`https://api.clickup.com/api/v2/list/${listId}/task`, tok, { method: "POST", headers: hdr, body: { name: title, description: String(a.notes || "").slice(0, 4000) } });
    result = { done: "Added task to your ClickUp.", url: r.url };
  } else if (p === "monday" && action === "add-task") {
    const title = String(a.title || "").trim().slice(0, 250); if (!title) throw httpError(400, "The item has no title.");
    const boards = await api("https://api.monday.com/v2", "", { method: "POST", headers: { Authorization: tok }, body: { query: "{ boards(limit:1) { id name } }" } });
    const boardId = boards?.data?.boards?.[0]?.id;
    if (!boardId) throw httpError(400, "No Monday.com board found.");
    const created = await api("https://api.monday.com/v2", "", { method: "POST", headers: { Authorization: tok }, body: { query: "mutation($b:ID!,$n:String!){ create_item(board_id:$b,item_name:$n){ id } }", variables: { b: boardId, n: title } } });
    if (created?.errors?.length) throw httpError(502, created.errors[0].message);
    result = { done: `Added item to Monday.com (${boards.data.boards[0].name}).` };
  } else if (p === "zoom" && action === "create-meeting") {
    const t = eventTimes(a, tz), mins = t.allDay ? 60 : Math.max(15, Math.min(600, Math.round((new Date(t.end + "Z") - new Date(t.start + "Z")) / 60000) || 60));
    const r = await api("https://api.zoom.us/v2/users/me/meetings", tok, { method: "POST", body: { topic: String(a.title || "Meeting").slice(0, 200), type: 2, start_time: t.allDay ? t.start + "T09:00:00" : t.start, timezone: t.zone, duration: mins, agenda: String(a.details || "").slice(0, 2000) } });
    result = { done: `Zoom meeting created${r.join_url ? ": " + r.join_url : ""}.`, url: r.join_url };
  } else throw httpError(400, "Unknown action.");
  await db.run("INSERT INTO plugin_activity(user_id, plugin_id, action, detail) VALUES(?,?,?,?)", user.id, "account:" + p, action, String(result.done).slice(0, 200)).catch(() => {});
  return result;
}

// ---- Reading, for Sam's answers: only when the message is clearly about that account ----
async function forMessage(user, message) {
  const have = await connectedSet(user.id), out = [], m = String(message);
  const run = async (p, name, f) => { try { out.push({ name, text: await f(await token(user.id, p)) }); } catch (e) { out.push({ name, text: `${name} didn't answer (${e.message}).` }); } };
  if (have.has("github") && /\b(my )?(github|repos?|repositories|issues?|pull requests?|PRs?)\b/i.test(m) && /\b(github|repo|issue|pull request)\b/i.test(m))
    await run("github", "Your GitHub", async t => { const r = await api("https://api.github.com/user/repos?sort=updated&per_page=15", t); return "Your repositories (most recently updated): " + r.map(x => `${x.full_name}${x.private ? " (private)" : ""}, ${x.open_issues_count} open issues`).join("; "); });
  if (have.has("render") && /\b(render|my services|deploys?)\b/i.test(m) && /\brender\b/i.test(m))
    await run("render", "Your Render", async t => { const r = await api("https://api.render.com/v1/services?limit=20", t); return "Your Render services: " + r.map(x => `${x.service.name} (${x.service.id}, ${x.service.type}${x.service.suspended === "suspended" ? ", suspended" : ""})`).join("; "); });
  if (have.has("vercel") && /\bvercel\b/i.test(m))
    await run("vercel", "Your Vercel", async t => { const r = await api("https://api.vercel.com/v9/projects?limit=15", t); return "Your Vercel projects: " + (r.projects || []).map(x => `${x.name} (${x.framework || "web"})`).join("; ") || "none"; });
  if (have.has("gitlab") && /\bgitlab\b/i.test(m))
    await run("gitlab", "Your GitLab", async t => { const r = await api("https://gitlab.com/api/v4/projects?membership=true&order_by=last_activity_at&per_page=15", t); return "Your GitLab projects: " + (r || []).map(x => x.path_with_namespace).join("; ") || "none"; });
  if (have.has("linear") && /\blinear\b/i.test(m))
    await run("linear", "Your Linear", async t => { const d = await linearGql(t, "{ viewer { assignedIssues(first:10) { nodes { identifier title state { name } } } } }"); return "Your Linear issues: " + (d.viewer?.assignedIssues?.nodes || []).map(i => `${i.identifier}: ${i.title} (${i.state?.name || ""})`).join("; ") || "none"; });
  if (have.has("jira") && /\bjira\b/i.test(m))
    await run("jira", "Your Jira", async raw => { const c = creds2("jira", raw); const auth = "Basic " + Buffer.from(`${c.email}:${c.key}`).toString("base64"); const d = await api(`https://${c.domain}/rest/api/3/search/jql?jql=${encodeURIComponent("assignee=currentUser() ORDER BY updated DESC")}&maxResults=10&fields=summary,status`, "", { headers: { Authorization: auth } }); return "Your Jira issues: " + (d.issues || []).map(i => `${i.key}: ${i.fields?.summary} (${i.fields?.status?.name || ""})`).join("; ") || "none"; });
  if (have.has("gdrive") && /\b(google drive|gdrive|drive files?)\b/i.test(m))
    await run("gdrive", "Your Google Drive", async t => { const r = await api("https://www.googleapis.com/drive/v3/files?pageSize=12&orderBy=modifiedTime%20desc&fields=files(name,mimeType,modifiedTime)", t); return "Recent Google Drive files: " + (r.files || []).map(f => f.name).join("; ") || "none"; });
  if (have.has("onedrive") && /\b(onedrive|sharepoint)\b/i.test(m))
    await run("onedrive", "Your OneDrive", async t => { const r = await api("https://graph.microsoft.com/v1.0/me/drive/recent?$top=12", t); return "Recent OneDrive files: " + (r.value || []).map(f => f.name).join("; ") || "none"; });
  if (have.has("airtable") && /\bairtable\b/i.test(m))
    await run("airtable", "Your Airtable", async t => { const r = await api("https://api.airtable.com/v0/meta/bases", t); return "Your Airtable bases: " + (r.bases || []).map(b => `${b.name} (${b.id})`).join("; ") || "none"; });
  if (have.has("hubspot") && /\bhubspot\b/i.test(m))
    await run("hubspot", "Your HubSpot", async t => { const r = await api("https://api.hubapi.com/crm/v3/objects/contacts?limit=10&properties=firstname,lastname,email", t); return "Recent HubSpot contacts: " + (r.results || []).map(x => [x.properties?.firstname, x.properties?.lastname, x.properties?.email].filter(Boolean).join(" ")).join("; ") || "none"; });
  if (have.has("stripe_acc") && /\bstripe\b/i.test(m))
    await run("stripe_acc", "Your Stripe", async t => { const b = await api("https://api.stripe.com/v1/balance", t); return "Stripe balance: " + (b.available || []).map(x => `${(x.amount / 100).toFixed(2)} ${String(x.currency || "").toUpperCase()}`).join(", ") || "none"; });
  if (have.has("google") && /\b(my )?(calendar|schedule|diary|what('s| is) on|events?)\b/i.test(m) && /\b(google|calendar|schedule|diary)\b/i.test(m))
    await run("google", "Your Google Calendar", async t => { const r = await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=10&timeMin=${encodeURIComponent(new Date().toISOString())}`, t); return "Upcoming events: " + (r.items || []).map(e => `${e.summary || "(no title)"} at ${e.start?.dateTime || e.start?.date}`).join("; ") || "none"; });
  if (have.has("microsoft") && /\b(outlook|my calendar|schedule|diary)\b/i.test(m) && /\b(outlook|calendar|schedule|diary)\b/i.test(m) && !have.has("google"))
    await run("microsoft", "Your Outlook calendar", async t => { const now = new Date().toISOString(), wk = new Date(Date.now() + 14 * 864e5).toISOString(); const r = await api(`https://graph.microsoft.com/v1.0/me/calendarView?startDateTime=${now}&endDateTime=${wk}&$top=10&$orderby=start/dateTime`, t); return "Upcoming events: " + (r.value || []).map(e => `${e.subject} at ${e.start?.dateTime} (${e.start?.timeZone})`).join("; ") || "none"; });
  return out;
}

// What Sam can now do for real, for his instructions.
async function prompt(user) {
  const customConns = require("./custom-connections");
  const [have, customPrompt] = await Promise.all([connectedSet(user.id), customConns.prompt(user.id).catch(() => "")]);
  if (!have.size && !customPrompt) return "";
  let out = "";
  if (have.size) {
    const can = [];
    if (have.has("email_login")) can.push("send emails from their signed-in email inbox (use the email cards; they press Confirm & Send)");
    if (have.has("google")) can.push("send emails from their Gmail and add Google Calendar events (use the email/event cards; they press Send now / Add)");
    if (have.has("microsoft")) can.push("send emails from their Outlook and add Outlook calendar events (email/event cards)");
    if (have.has("notion")) can.push("save documents to their Notion (doc cards)");
    if (have.has("gdrive")) can.push("save documents to their Google Drive (doc cards)");
    if (have.has("onedrive")) can.push("save documents to their OneDrive (doc cards)");
    if (have.has("canva")) can.push("start designs in their Canva (design cards)");
    if (have.has("spotify")) can.push("make Spotify playlists (music cards)");
    if (have.has("github")) can.push('open GitHub issues: ```ezer-action {"type":"issue","repo":"owner/name","title":"…","body":"…"}```');
    if (have.has("gitlab")) can.push('open GitLab issues: ```ezer-action {"type":"issue","repo":"group/project","title":"…","body":"…"}```');
    if (have.has("linear")) can.push('create Linear issues: ```ezer-action {"type":"issue","title":"…","body":"…"}```');
    if (have.has("jira")) can.push('create Jira issues: ```ezer-action {"type":"issue","project":"KEY","title":"…","body":"…"}```');
    if (have.has("render")) can.push('start Render deploys: ```ezer-action {"type":"deploy","serviceId":"srv-…","name":"service name"}```');
    for (const [p, t] of [
      ["whatsapp", "send WhatsApp messages from their business number (message cards with \"to\": full number with country code)"],
      ["telegram", "send messages through their Telegram bot (message cards)"],
      ["discord", "post to their Discord channel (message cards)"],
      ["slack", "post in their Slack (message cards with \"channel\": channel name)"],
      ["linkedin", "publish LinkedIn posts (post cards)"],
      ["dropbox", "save documents to their Dropbox (doc cards)"],
      ["todoist", "add to-dos to their Todoist (task cards)"],
      ["asana", "add tasks to their Asana (task cards)"],
      ["trello", "add cards to their Trello (task cards)"],
      ["clickup", "add tasks to their ClickUp (task cards)"],
      ["monday", "add items to their Monday.com (task cards)"],
      ["zoom", "create Zoom meetings (event cards)"]
    ]) if (have.has(p)) can.push(t);
    const K = require("./plugins").ACTION_KINDS, kinds = new Set();
    if (["whatsapp", "telegram", "discord", "slack"].some(p => have.has(p))) kinds.add("message");
    if (have.has("linkedin")) kinds.add("post");
    if (["dropbox", "notion", "gdrive", "onedrive"].some(p => have.has(p))) kinds.add("doc");
    if (["todoist", "asana", "trello", "clickup", "monday"].some(p => have.has(p))) kinds.add("task");
    if (["google", "microsoft", "zoom"].some(p => have.has(p))) kinds.add("event");
    if (have.has("google") || have.has("microsoft") || have.has("email_login")) kinds.add("email");
    if (have.has("canva")) kinds.add("design");
    if (have.has("spotify")) kinds.add("music");
    if (can.length) {
      out += "\n\nCONNECTED ACCOUNTS: the user logged in to their own accounts so Ezer can " + can.join("; ") + ". Put each item in its own ```ezer-action``` fenced block with valid JSON" + (kinds.size ? ", formats: " + [...kinds].map(k => K[k]).join("; ") : "") + ". Things only happen when they press the button on your card and confirm, so never say you already sent or created anything." +
        (["github", "render", "vercel", "gitlab", "linear", "jira", "gdrive", "onedrive", "airtable", "hubspot", "stripe_acc", "google", "microsoft"].some(p => have.has(p)) ? " Live data from these accounts may appear below under PLUGIN RESULTS." : "");
    }
  }
  return out + customPrompt;
}

async function syncSocialFeed(userId, provider) {
  const tok = await token(userId, provider);
  if (!tok) throw httpError(400, `Connect your ${PROVIDERS[provider]?.name || provider} account first.`);
  if (provider === "youtube") {
    const isApiKey = /^AIza[A-Za-z0-9_-]{20,}$/.test(String(tok));
    const url = isApiKey
      ? `https://www.googleapis.com/youtube/v3/videos?part=snippet&chart=mostPopular&maxResults=12&videoCategoryId=27&key=${encodeURIComponent(tok)}`
      : "https://www.googleapis.com/youtube/v3/videos?part=snippet&myRating=like&maxResults=12";
    const d = isApiKey ? await (await fetchImpl(url, { signal: AbortSignal.timeout(15000) })).json() : await api(url, tok);
    if (d?.error) throw httpError(502, d.error.message || "YouTube API error");
    return (d?.items || []).map(it => {
      const vid = typeof it.id === "string" ? it.id : it.id?.videoId;
      if (!vid) return null;
      return {
        source: "youtube",
        externalId: vid,
        externalUrl: `https://www.youtube.com/shorts/${vid}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?playsinline=1&rel=0`,
        thumbUrl: it.snippet?.thumbnails?.high?.url || it.snippet?.thumbnails?.default?.url || "",
        title: it.snippet?.title || "YouTube Short",
        caption: String(it.snippet?.description || "").slice(0, 260),
        creatorHandle: it.snippet?.channelTitle || "YouTube",
        category: "youtube"
      };
    }).filter(Boolean);
  }
  if (provider === "tiktok") {
    const d = await api("https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,cover_image_url,share_url,duration", tok, { method: "POST", body: { max_count: 12 } });
    return (d?.data?.videos || []).map(v => ({
      source: "tiktok",
      externalId: String(v.id),
      externalUrl: v.share_url || `https://www.tiktok.com/@tiktok/video/${v.id}`,
      embedUrl: `https://www.tiktok.com/embed/v2/${encodeURIComponent(String(v.id))}`,
      thumbUrl: v.cover_image_url || "",
      title: v.title || v.video_description?.slice(0, 80) || "TikTok Video",
      caption: String(v.video_description || "").slice(0, 260),
      creatorHandle: "TikTok",
      category: "tiktok"
    }));
  }
  if (provider === "x") {
    const me = await api("https://api.twitter.com/2/users/me", tok);
    const uid = me?.data?.id;
    const uname = me?.data?.username || "x";
    if (!uid) return [];
    const d = await api(`https://api.twitter.com/2/users/${encodeURIComponent(uid)}/tweets?max_results=10&tweet.fields=created_at,text`, tok);
    return (d?.data || []).map(tw => ({
      source: "x",
      externalId: String(tw.id),
      externalUrl: `https://x.com/${encodeURIComponent(uname)}/status/${encodeURIComponent(tw.id)}`,
      embedUrl: `https://platform.twitter.com/embed/Tweet.html?id=${encodeURIComponent(tw.id)}&theme=dark`,
      thumbUrl: "",
      title: String(tw.text || "X Post").slice(0, 85),
      caption: String(tw.text || "").slice(0, 260),
      creatorHandle: "@" + uname,
      category: "x"
    }));
  }
  if (provider === "instagram") {
    const d = await api("https://graph.instagram.com/me/media?fields=id,caption,media_type,permalink,thumbnail_url,media_url&limit=12", tok);
    return (d?.data || []).filter(m => m.permalink).map(m => {
      const code = (String(m.permalink).match(/\/(?:reel|p)\/([A-Za-z0-9_-]+)/) || [])[1];
      return {
        source: "instagram",
        externalId: String(m.id),
        externalUrl: m.permalink,
        embedUrl: code ? `https://www.instagram.com/reel/${code}/embed/` : "",
        thumbUrl: m.thumbnail_url || m.media_url || "",
        title: String(m.caption || "Instagram Reel").slice(0, 85),
        caption: String(m.caption || "").slice(0, 260),
        creatorHandle: "Instagram",
        category: "instagram"
      };
    });
  }
  throw httpError(400, "Unsupported social feed provider.");
}

module.exports = {
  CATEGORIES, PROVIDERS, configured, oauthConfigured, deviceConfigured, credSource,
  setSecret, enc, dec, loadOAuthConfig, saveOAuthConfig, deleteOAuthConfig, setupList,
  startLogin, finishLogin, startGithubDeviceLogin, pollGithubDeviceLogin,
  startEmailLogin, finishEmailLogin, redirectUri, saveApiKey, disconnect, list, token, act,
  syncSocialFeed,
  forMessage, prompt, connectedSet, eventTimes, notionBlocks, _setFetch, _setSmtpSend
};
