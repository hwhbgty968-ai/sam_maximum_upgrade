// Password check for Creator actions that can change the live app. Resolves true once the server accepts it.
let ezConfirming = null;
function ezAskPassword() {
  if (ezConfirming) return ezConfirming;
  ezConfirming = new Promise(resolve => {
    const wrap = document.createElement("div");
    wrap.id = "ezConfirm";
    wrap.style.cssText = "position:fixed;inset:0;z-index:100000;background:#000a;display:flex;align-items:center;justify-content:center;padding:16px";
    wrap.innerHTML = '<form style="background:#12163a;color:#fff;border:1px solid #ffffff33;border-radius:14px;padding:20px;width:100%;max-width:360px;display:grid;gap:10px" role="dialog" aria-modal="true" aria-label="Confirm your password"><b>Confirm your password</b><span style="font-size:13px;opacity:.8">This action can change the live app, so Ezer checks it is really you.</span><input type="password" autocomplete="current-password" aria-label="Password" required style="padding:10px;border-radius:8px;border:1px solid #ffffff44;background:#090c26;color:#fff"><span role="alert" style="color:#ff9c9c;font-size:13px"></span><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" style="padding:8px 14px;border-radius:8px;border:1px solid #ffffff44;background:transparent;color:#fff">Cancel</button><button type="submit" style="padding:8px 14px;border-radius:8px;border:0;background:#6b5cff;color:#fff;font-weight:700">Confirm</button></div></form>';
    const form = wrap.querySelector("form"), input = wrap.querySelector("input"), msg = wrap.querySelector('[role="alert"]');
    const close = ok => { wrap.remove(); ezConfirming = null; resolve(ok); };
    wrap.querySelector('button[type="button"]').onclick = () => close(false);
    wrap.onkeydown = e => { if (e.key === "Escape") close(false); };
    form.onsubmit = async e => {
      e.preventDefault(); msg.textContent = "";
      const r = await fetch("/api/creator/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: input.value }) }).catch(() => null);
      if (r && r.ok) return close(true);
      msg.textContent = (r && (await r.json().catch(() => ({}))).error) || "Couldn't check the password. Try again.";
    };
    document.body.append(wrap); input.focus();
  });
  return ezConfirming;
}
