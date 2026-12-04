const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const html = fs.readFileSync(path.join(repo, "public/index.html"), "utf8");
// both account buttons are painted from one place, after login and after every picture change
for (const s of ["function paintMyAvatar()", "[side,$('easyAcct')]", "paintMyAvatar();refreshMyAvatar()}", "if(ok)refreshMyAvatar();", "showMsg('Removed.',true);refreshMyAvatar();", "function avRefreshMine(){refreshMyAvatar();", ".avatar .my-pic,.easy-acct .my-pic"]) assert.ok(html.includes(s), s);
console.log("my-avatar: all checks passed");
