# Publishing the Ezer Tab Guide on the Chrome Web Store

Everything here is ready to paste. Publishing needs **your** Google account: Chrome charges a one-time
**$5 developer registration fee**, and Google reviews the extension (usually a few days, sometimes longer).
Until it's published, people install it by hand from https://ezer.uk/tab-guide (that keeps working afterwards too).

## 1. Register (once)
1. Go to https://chrome.google.com/webstore/devconsole and sign in with the Google account that should own Ezer's listing.
2. Accept the agreement and pay the one-time $5 fee. Verify your contact email when asked.

## 2. Upload the package
1. Download **https://ezer.uk/downloads/ezer-tab-guide-store.zip**. (It's built for the store: the files are at the top level and it points at https://ezer.uk.)
2. In the developer console press **New item** and upload that zip.

## 3. Store listing (copy and paste)
**Name:** Ezer Tab Guide

**Summary (max 132 characters):**
Ask Sam about any tab: answers, step-by-step guides, summaries and checks of your work. Only looks when you ask.

**Category:** Productivity (or Education)  **Language:** English (UK)

**Description:**
```
Ask Sam, the AI assistant in Ezer, about the website you're on.

Press the Ezer button (or Alt+Shift+S) and ask anything. Sam sees that tab and:
• 💬 answers your question, about the page or anything else
• 🎯 answers the question on screen: quizzes, worksheets, forms, with how to get each answer
• 🧭 guides you step by step ("How do I turn on two-factor sign-in here?")
• 💡 explains what a page is and how to use it
• 📝 summarises long pages
• ✅ checks your work (essays, answers, code, forms) and says how to fix mistakes

Right-click any text → "Ask Sam about…" to ask about just that bit.
Every answer is saved to your Ezer chats so you can carry on there.

Private by design: the Tab Guide only looks at a tab when you press a button. It never runs in the
background, never reads other tabs, and never asks for passwords or card details.

You need a free Ezer account: https://ezer.uk
```

**Images** (in this folder):
- Store icon: `icon-128.png`
- Screenshot: `screenshot-1280x800.png`
- Small promo tile: `promo-tile-440x280.png`

## 4. Privacy tab (copy and paste)
**Single purpose:**
Lets the user ask Ezer's AI assistant about the browser tab they are currently on and shows the answer.

**Permission justifications:**
- `activeTab`: to read the tab the user is on, only when they press a button in the popup or the right-click menu.
- `scripting`: to read the visible text (and any selected text) of that one tab when the user asks, so Sam can answer about it.
- `storage`: to remember the user's optional connect key and the current conversation in the popup.
- `contextMenus`: adds "Ask Sam about …" to the right-click menu.
- Host permission `https://ezer.uk/*`: to send the user's question to Ezer and get the answer, and to show "installed" on Ezer's own setup page.
- Remote code: **No**, all code is in the package.

**Data usage:** tick
- Website content (the page text/screenshot the user chooses to send)
- Authentication information (the optional Ezer connect key, kept only on the device)

And certify all three: not sold to third parties; not used for unrelated purposes; not used for creditworthiness or lending.

**Privacy policy URL:** https://ezer.uk/privacy

## 5. Submit, then switch on "Add to Chrome" in Ezer
1. Press **Submit for review**. Distribution: Public (or Unlisted if you only want people with the link).
2. When it's approved, copy the listing's address (it looks like `https://chromewebstore.google.com/detail/ezer-tab-guide/abcdefghijklmnopabcdefghijklmnop`).
3. In Render → the Ezer service → **Environment**, add `EZER_TAB_GUIDE_STORE_URL` = that address, and save.
   Ezer then shows a one-click **➕ Add to Chrome** button in Settings and on ezer.uk/tab-guide.

## Updating it later
Bump `version` in `extension/tab-guide/manifest.json`, deploy Ezer, download the store zip again, and upload
it in the developer console (Package → Upload new package). Chrome updates everyone automatically.
