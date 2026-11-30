// Without a paid Apple Developer ID the Mac app is "ad-hoc" signed, which Apple Silicon needs to run it at all.
// (macOS still asks once before the first open: System Settings → Privacy & Security → Open Anyway.)
// With an Apple Developer ID (CSC_LINK secret set in GitHub), electron-builder signs properly instead.
const { execFileSync } = require("child_process");
const path = require("path");
exports.default = async ctx => {
  if (ctx.electronPlatformName !== "darwin" || process.env.CSC_LINK) return;
  const appPath = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], { stdio: "inherit" });
  console.log("ad-hoc signed", appPath);
};
