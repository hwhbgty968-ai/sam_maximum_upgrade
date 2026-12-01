# Ezer database map

What each table stores and how sensitive it is. Written from the schema in the code (`lib/db.js` and the modules that add their own tables), not from the live Neon database, so check it against Neon before relying on it for a decision. Tables are created and migrated by the code at startup; nobody edits the schema by hand.

Sensitivity: **High** = personal content or secrets. **Medium** = personal but low-risk, or usage records tied to a person. **Low** = settings and counters.

## Accounts and sign-in
| Table | What it stores | Sensitivity |
|---|---|---|
| `users` | One row per member: username, password hash (bcrypt, never the password), age, role, plan, email, settings, avatar, chat PIN hash | High |
| `user_sessions` | Login sessions | High |
| `password_resets`, `email_tokens` | Hashed one-time tokens for password resets and email confirmation | High |
| `admin_invites` | Admin invitations (hashed token, who invited whom, status) | Medium |
| `extension_keys` | Hashed keys for the browser extension | High |
| `connected_accounts` | Members' connected outside accounts (GitHub, Google and others); access and refresh tokens are stored encrypted | High |
| `audit_log` | Admin actions: who did what to whom | Medium |

## Sam: chats and memory
| Table | What it stores | Sensitivity |
|---|---|---|
| `conversations`, `messages` | Every chat and every message in it | High |
| `memories` | Notes members ask Sam to remember | High |
| `private_conversations`, `private_messages`, `private_memories` | The Creator's separate Private Mode workspace | High |
| `chat_shares` | Public read-only share links for chats | Medium |
| `assistants`, `prompts`, `prompt_likes`, `prompt_reports` | Custom assistants and the shared prompt library | Low |

## Create, Learn and Studio
| Table | What it stores | Sensitivity |
|---|---|---|
| `creations`, `creation_versions` | Documents, designs and quizzes, with every saved version | High |
| `lessons`, `lesson_chunks` | Lesson transcripts and Sam's notes (audio is never stored) | High |
| `media_assets` | A record of each generated image: file name, prompt, size. The image file itself is on the server's disk, not in the database | Medium |
| `workspace_apps`, `workspace_app_versions`, `app_data` | Ezer 44 apps, their versions, and the data each published app saves | High |
| `workspace_projects`, `workspace_tasks`, `workspace_notes` | Projects, tasks and notes | Medium |

## Community
| Table | What it stores | Sensitivity |
|---|---|---|
| `dm_threads`, `dm_members`, `dm_messages`, `dm_reactions` | Direct and group messages | High |
| `dm_friends`, `dm_blocks` | Friend requests and blocks | Medium |
| `dm_reports` | Reports of messages or people, with a snapshot of the evidence and the review outcome | High |
| `community_messages` | Member-to-member messages, separate from the `dm_` tables | High |
| `notifications`, `push_subs` | In-app notifications and push subscriptions per device | Medium |

## Plans, credits and usage
| Table | What it stores | Sensitivity |
|---|---|---|
| `credit_ledger` | Every credit added, held or used, per member and month. This is the usage ledger | Medium |
| `daily_usage` | Uses of each limited tool per member per day (the daily plan limits) | Low |
| `usage_log` | Each AI call: provider, model, token counts, whether it worked | Medium |
| `guest_usage` | Message counts for guests, by anonymous bucket and day | Low |
| `shop_owned` | Themes and looks a member has bought with credits | Low |
| `app_settings` | Site-wide settings, including plan allowances, credit costs and daily limits | Low |

## Arcade
| Table | What it stores | Sensitivity |
|---|---|---|
| `arcade_scores` | Leaderboard scores (visitor IP only as a salted hash) | Low |
| `arcade_plays`, `arcade_live` | Finished runs and who is playing now, for the admin dashboard | Low |
| `arcade_gifts`, `arcade_cosmetics`, `arcade_saves` | Coin gifts, leaderboard cosmetics and saved game progress | Low |

## Running the site
| Table | What it stores | Sensitivity |
|---|---|---|
| `error_log` | Server errors with route and stack trace | Medium |
| `telemetry` | Product events | Medium |
| `self_upgrades`, `advice` | Sam's proposed code upgrades and members' ideas for Ezer | Low |
| `plugin_connections`, `plugin_activity` | Which plugins a member switched on, and what they did | Medium |

## Things to check in Neon itself
- That this list matches the tables actually present, and that there are no leftover tables from old versions.
- Who has access to the Neon project, and that the app connects with its own role.
- That a backup branch really is made before each Sam upgrade (the code asks for one when `NEON_API_KEY` and `NEON_PROJECT_ID` are set).

## Not in the database
- Generated image files are written to the server's disk (`DATA_DIR/generated-images`). Check on Render whether that disk survives a redeploy; if not, the files need object storage.
- API keys for AI providers live in Render environment variables, not in any table.
