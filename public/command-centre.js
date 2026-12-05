// Command Centre UI: scheduled tasks (natural language + form, history, pause/resume/delete, run now)
// and Research Agent (live SSE progress, hard caps, Stop button, verify.js source-link badge).
(function () {
  const $ = id => document.getElementById(id);
  const mk = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  let pollTimer = null;
  let activeAgentRunId = null;
  let activeAgentAbort = null;
  const openHistory = new Set();

  async function req(url, opts = {}) {
    const r = await fetch(url, {
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts
    });
    const text = await r.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
    if (!r.ok) {
      const err = new Error(data.error || `Request failed (${r.status})`);
      err.code = data.code;
      throw err;
    }
    return data;
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    try { return new Date(iso).toLocaleString(); } catch { return iso; }
  }

  function localTz() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
  }

  function openChat(convId) {
    if (!convId) return;
    if (typeof window.showSection === "function") window.showSection("chat");
    if (typeof window.openConversation === "function") window.openConversation(Number(convId)).catch(() => {});
  }

  function renderVerifyBadge(container, v) {
    container.replaceChildren();
    if (!v || !v.status) return;
    const badge = mk("div", "verify v-" + v.status, (v.status === "sourced" ? "✓ " : "⚠ ") + v.label);
    badge.title = v.detail || "";
    badge.tabIndex = 0;
    badge.addEventListener("click", () => {
      badge.dataset.open = badge.dataset.open ? "" : "1";
      badge.textContent = (v.status === "sourced" ? "✓ " : "⚠ ") + v.label + (badge.dataset.open && v.detail ? " — " + v.detail : "");
    });
    container.append(badge);
  }

  // ---- Scheduled Tasks ----
  function renderQuota(q) {
    const el = $("ccQuota");
    if (!el || !q) return;
    el.replaceChildren();
    if (q.unlimited) {
      el.textContent = `Active tasks: ${q.active} (Creator — unlimited)`;
    } else if (q.limit === 0) {
      el.append(mk("span", null, "Scheduled tasks aren't included on your plan. Premium gets up to 5 and Max up to 20. "));
      const btn = mk("button", "link-btn", "See Premium & Max plans →");
      btn.type = "button";
      btn.addEventListener("click", () => { if (typeof window.showSection === "function") window.showSection("plans"); });
      el.append(btn);
    } else {
      el.textContent = `Active tasks: ${q.active} / ${q.limit} (${q.planLabel})`;
    }
  }

  async function loadRunHistory(taskId, box) {
    box.replaceChildren(mk("div", "muted", "Loading history…"));
    try {
      const d = await req(`/api/schedules/${taskId}/runs`);
      box.replaceChildren();
      if (!d.runs || !d.runs.length) {
        box.append(mk("div", "muted", "No runs yet."));
        return;
      }
      for (const r of d.runs) {
        const row = mk("div", "cc-run-row");
        const head = mk("div", "cc-run-head");
        head.append(
          mk("span", "cc-pill cc-st-" + r.status, r.status),
          mk("span", "muted", `${fmtDate(r.startedAt)} · ${r.trigger}${r.model ? " · " + r.model : ""}${r.creditsCharged ? " · " + r.creditsCharged + " credits" : ""}`)
        );
        row.append(head);
        if (r.summary) row.append(mk("div", "cc-run-text", r.summary));
        if (r.error) row.append(mk("div", "cc-err", r.error));
        if (r.conversationId) {
          const btn = mk("button", "link-btn", "Open conversation →");
          btn.type = "button";
          btn.addEventListener("click", () => openChat(r.conversationId));
          row.append(btn);
        }
        box.append(row);
      }
    } catch (e) {
      box.replaceChildren(mk("div", "cc-err", e.message));
    }
  }

  function renderTasks(tasks) {
    const list = $("ccTaskList");
    if (!list) return;
    list.replaceChildren();
    if (!tasks || !tasks.length) {
      list.append(mk("div", "muted", "No scheduled tasks yet. Try typing \"every weekday at 8am, summarise the BBC tech news\" above."));
      return;
    }
    for (const t of tasks) {
      const card = mk("div", "cc-task-card");
      const top = mk("div", "cc-task-top");
      const left = mk("div");
      left.append(mk("strong", null, t.title));
      const meta = mk("div", "muted cc-meta", `${t.scheduleText} (${t.timezone}) · Mode: ${t.mode}`);
      left.append(meta);
      const pill = mk("span", "cc-pill cc-st-" + (t.running ? "running" : t.status), t.running ? "Running…" : t.status);
      top.append(left, pill);
      card.append(top);

      card.append(mk("div", "cc-prompt-preview", t.prompt));

      const times = mk("div", "cc-times muted");
      times.append(
        mk("span", null, `Next run: ${t.status === "active" ? fmtDate(t.nextRunAt) : "Paused"}`),
        mk("span", null, `Last run: ${t.lastRunAt ? fmtDate(t.lastRunAt) + (t.lastStatus ? " (" + t.lastStatus + ")" : "") : "Never"}`)
      );
      card.append(times);

      if (t.pauseReason) card.append(mk("div", "cc-warn", t.pauseReason));
      if (t.lastSummary) {
        const resBox = mk("div", "cc-last-res");
        resBox.append(mk("span", null, t.lastSummary));
        if (t.lastConversationId) {
          const openBtn = mk("button", "link-btn", "Open last result →");
          openBtn.type = "button";
          openBtn.addEventListener("click", () => openChat(t.lastConversationId));
          resBox.append(openBtn);
        }
        card.append(resBox);
      } else if (t.lastError) {
        card.append(mk("div", "cc-err", "Last error: " + t.lastError));
      }

      const actions = mk("div", "cc-actions");
      const runBtn = mk("button", "ghost-btn", t.running ? "Running…" : "Run now");
      runBtn.type = "button";
      runBtn.disabled = t.running;
      runBtn.addEventListener("click", async () => {
        runBtn.disabled = true;
        runBtn.textContent = "Running…";
        setTaskMsg("");
        try {
          const r = await req(`/api/schedules/${t.id}/run`, { method: "POST" });
          setTaskMsg(r.ok ? `Ran "${t.title}".` : (r.error || "Run failed."));
        } catch (e) {
          setTaskMsg(e.message);
        } finally {
          await loadTasks();
        }
      });

      const toggleBtn = mk("button", "ghost-btn", t.status === "active" ? "Pause" : "Resume");
      toggleBtn.type = "button";
      toggleBtn.addEventListener("click", async () => {
        toggleBtn.disabled = true;
        setTaskMsg("");
        try {
          await req(`/api/schedules/${t.id}/${t.status === "active" ? "pause" : "resume"}`, { method: "POST" });
          await loadTasks();
        } catch (e) {
          setTaskMsg(e.message);
          toggleBtn.disabled = false;
        }
      });

      const histBtn = mk("button", "ghost-btn", openHistory.has(t.id) ? "Hide history" : "History");
      histBtn.type = "button";
      const histBox = mk("div", "cc-hist" + (openHistory.has(t.id) ? "" : " hidden"));
      histBtn.addEventListener("click", async () => {
        if (openHistory.has(t.id)) {
          openHistory.delete(t.id);
          histBox.classList.add("hidden");
          histBtn.textContent = "History";
        } else {
          openHistory.add(t.id);
          histBox.classList.remove("hidden");
          histBtn.textContent = "Hide history";
          await loadRunHistory(t.id, histBox);
        }
      });

      const delBtn = mk("button", "ghost-btn cc-danger", "Delete");
      delBtn.type = "button";
      delBtn.addEventListener("click", async () => {
        if (!confirm(`Delete scheduled task "${t.title}"?`)) return;
        delBtn.disabled = true;
        try {
          await req(`/api/schedules/${t.id}`, { method: "DELETE" });
          openHistory.delete(t.id);
          await loadTasks();
        } catch (e) {
          setTaskMsg(e.message);
          delBtn.disabled = false;
        }
      });

      actions.append(runBtn, toggleBtn, histBtn, delBtn);
      card.append(actions, histBox);
      list.append(card);
      if (openHistory.has(t.id)) loadRunHistory(t.id, histBox);
    }
  }

  function setTaskMsg(msg, code = null) {
    const el = $("ccTaskMsg");
    if (!el) return;
    el.replaceChildren();
    if (!msg) return;
    el.append(mk("span", null, msg));
    if (code === "PLAN_LIMIT" || code === "TASK_LIMIT" || code === "NO_CREDITS") {
      el.append(document.createTextNode(" "));
      const btn = mk("button", "link-btn", "Upgrade plan →");
      btn.type = "button";
      btn.addEventListener("click", () => { if (typeof window.showSection === "function") window.showSection("plans"); });
      el.append(btn);
    }
  }

  async function loadTasks() {
    try {
      const d = await req("/api/schedules");
      renderQuota(d.quota);
      renderTasks(d.tasks);
    } catch (e) {
      setTaskMsg(e.message);
    }
  }

  // ---- Research Agent ----
  function renderSteps(box, steps) {
    box.replaceChildren();
    if (!steps || !steps.length) return;
    for (const s of steps) {
      const row = mk("div", "cc-step");
      const icon = s.status === "done" ? "✓" : s.status === "running" ? "…" : s.status === "failed" ? "!" : s.status === "skipped" ? "–" : "○";
      row.append(
        mk("span", "cc-step-ic", icon),
        mk("span", "cc-step-q", `${s.index + 1}. ${s.query}`),
        mk("span", "muted", s.status === "done" ? `${s.resultCount} source${s.resultCount === 1 ? "" : "s"}` : s.status)
      );
      box.append(row);
    }
  }

  function renderAgentRuns(runs) {
    const box = $("ccAgentRuns");
    if (!box) return;
    box.replaceChildren();
    if (!runs || !runs.length) {
      box.append(mk("div", "muted", "No research agent runs yet."));
      return;
    }
    for (const r of runs) {
      const row = mk("div", "cc-run-row");
      const top = mk("div", "cc-task-top");
      const left = mk("div");
      left.append(mk("strong", null, r.topic));
      left.append(mk("div", "muted cc-meta", `${fmtDate(r.startedAt)} · ${r.steps.length} step${r.steps.length === 1 ? "" : "s"} · ${r.sourceCount} source${r.sourceCount === 1 ? "" : "s"}${r.creditsCharged ? " · " + r.creditsCharged + " credits" : ""}`));
      const right = mk("div", "cc-actions");
      right.append(mk("span", "cc-pill cc-st-" + r.status, r.status));
      if (r.status === "planning" || r.status === "searching" || r.status === "writing") {
        const stopBtn = mk("button", "ghost-btn cc-danger", "Stop");
        stopBtn.type = "button";
        stopBtn.addEventListener("click", () => stopAgent(r.id));
        right.append(stopBtn);
      }
      if (r.conversationId) {
        const openBtn = mk("button", "link-btn", "Open report →");
        openBtn.type = "button";
        openBtn.addEventListener("click", () => openChat(r.conversationId));
        right.append(openBtn);
      }
      top.append(left, right);
      row.append(top);
      if (r.verification) {
        const vb = mk("div");
        renderVerifyBadge(vb, r.verification);
        row.append(vb);
      }
      if (r.error) row.append(mk("div", "cc-err", r.error));
      box.append(row);
    }
  }

  async function loadAgents() {
    try {
      const d = await req("/api/agents/research");
      renderAgentRuns(d.runs);
    } catch {}
  }

  async function stopAgent(runId) {
    const id = runId || activeAgentRunId;
    if (id) {
      await req(`/api/agents/research/${encodeURIComponent(id)}/stop`, { method: "POST" }).catch(() => {});
    }
    if (activeAgentAbort && (!runId || runId === activeAgentRunId)) {
      try { activeAgentAbort.abort(); } catch {}
    }
    await loadAgents();
  }

  async function startResearchAgent() {
    const topicEl = $("ccAgentTopic");
    const stepsEl = $("ccAgentSteps");
    const startBtn = $("ccAgentStart");
    const stopBtn = $("ccAgentStop");
    const statusEl = $("ccAgentStatus");
    const stepsBox = $("ccAgentLiveSteps");
    const reportEl = $("ccAgentReport");
    const verifyEl = $("ccAgentVerify");
    const openBtn = $("ccAgentOpenChat");

    const topic = String(topicEl?.value || "").trim();
    if (topic.length < 3) {
      statusEl.textContent = "Enter a topic to research (at least 3 characters).";
      return;
    }
    const maxSteps = Number(stepsEl?.value || 4);

    activeAgentAbort = new AbortController();
    activeAgentRunId = null;
    startBtn.disabled = true;
    stopBtn.classList.remove("hidden");
    openBtn.classList.add("hidden");
    stepsBox.replaceChildren();
    verifyEl.replaceChildren();
    reportEl.textContent = "";
    reportEl.classList.add("hidden");
    statusEl.textContent = "Planning search steps…";

    const liveSteps = [];
    let liveReport = "";

    try {
      const res = await fetch("/api/agents/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, maxSteps }),
        signal: activeAgentAbort.signal
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `Research failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const frame = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          for (const line of frame.split("\n")) {
            if (!line.startsWith("data: ")) continue;
            let ev;
            try { ev = JSON.parse(line.slice(6)); } catch { continue; }
            if (ev.runId) activeAgentRunId = ev.runId;
            if (ev.type === "start") {
              statusEl.textContent = `Planning up to ${ev.caps?.maxSteps || maxSteps} search steps (max ${ev.caps?.maxCredits || 25} credits)…`;
            } else if (ev.type === "plan") {
              liveSteps.length = 0;
              for (const s of ev.steps || []) liveSteps.push({ ...s });
              renderSteps(stepsBox, liveSteps);
              statusEl.textContent = `Planned ${liveSteps.length} search step${liveSteps.length === 1 ? "" : "s"}. Searching…`;
            } else if (ev.type === "step_start") {
              if (liveSteps[ev.index]) liveSteps[ev.index].status = "running";
              renderSteps(stepsBox, liveSteps);
              statusEl.textContent = `Step ${ev.index + 1}/${ev.total}: searching "${ev.query}"…`;
            } else if (ev.type === "step_done") {
              if (liveSteps[ev.index]) {
                liveSteps[ev.index].status = ev.failed ? "failed" : "done";
                liveSteps[ev.index].resultCount = ev.resultCount || 0;
              }
              renderSteps(stepsBox, liveSteps);
            } else if (ev.type === "writing") {
              statusEl.textContent = `Writing sourced report from ${ev.sourceCount || 0} source${ev.sourceCount === 1 ? "" : "s"}…`;
              reportEl.classList.remove("hidden");
            } else if (ev.type === "delta") {
              liveReport += ev.delta || "";
              reportEl.classList.remove("hidden");
              reportEl.textContent = liveReport;
            } else if (ev.type === "done") {
              if (ev.report) reportEl.textContent = ev.report;
              reportEl.classList.remove("hidden");
              renderVerifyBadge(verifyEl, ev.verification);
              statusEl.textContent = `Report complete (${ev.run?.sourceCount || 0} sources).`;
              if (ev.conversationId) {
                openBtn.dataset.convId = String(ev.conversationId);
                openBtn.classList.remove("hidden");
              }
            } else if (ev.type === "stopped") {
              if (ev.report) { reportEl.textContent = ev.report; reportEl.classList.remove("hidden"); }
              if (ev.verification) renderVerifyBadge(verifyEl, ev.verification);
              statusEl.textContent = ev.reason === "time_limit" ? "Stopped: time limit reached." : "Research agent stopped.";
              if (ev.conversationId) {
                openBtn.dataset.convId = String(ev.conversationId);
                openBtn.classList.remove("hidden");
              }
            } else if (ev.type === "error") {
              statusEl.textContent = ev.error || "Research agent failed.";
            }
          }
        }
      }
    } catch (e) {
      if (e.name === "AbortError") statusEl.textContent = "Research agent stopped.";
      else statusEl.textContent = e.message || "Research agent failed.";
    } finally {
      startBtn.disabled = false;
      stopBtn.classList.add("hidden");
      activeAgentAbort = null;
      activeAgentRunId = null;
      await loadAgents();
    }
  }

  // ---- Wire up form controls ----
  function init() {
    const tzInput = $("ccFormTz");
    if (tzInput && !tzInput.value) tzInput.value = localTz();

    const kindSel = $("ccFormKind");
    const syncFormVisibility = () => {
      if (!kindSel) return;
      const k = kindSel.value;
      $("ccRowInterval")?.classList.toggle("hidden", k !== "interval");
      $("ccRowTime")?.classList.toggle("hidden", k === "hourly" || k === "interval");
      $("ccRowDays")?.classList.toggle("hidden", k !== "weekly");
    };
    kindSel?.addEventListener("change", syncFormVisibility);
    syncFormVisibility();

    $("ccQuickForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      const input = $("ccPhrase");
      const btn = $("ccQuickBtn");
      const phrase = String(input?.value || "").trim();
      if (!phrase) return;
      btn.disabled = true;
      setTaskMsg("");
      try {
        await req("/api/schedules", {
          method: "POST",
          body: JSON.stringify({ phrase, timezone: localTz() })
        });
        input.value = "";
        setTaskMsg("Scheduled! Sam will run it automatically and notify you.");
        await loadTasks();
      } catch (err) {
        setTaskMsg(err.message, err.code);
      } finally {
        btn.disabled = false;
      }
    });

    $("ccManualForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      const btn = $("ccManualBtn");
      btn.disabled = true;
      setTaskMsg("");
      try {
        const days = [...document.querySelectorAll("#ccRowDays input[type=checkbox]:checked")].map(c => Number(c.value));
        const body = {
          title: $("ccFormTitle")?.value || "",
          prompt: $("ccFormPrompt")?.value || "",
          scheduleKind: $("ccFormKind")?.value || "daily",
          intervalHours: Number($("ccFormInterval")?.value || 1),
          time: $("ccFormTime")?.value || "08:00",
          days,
          timezone: ($("ccFormTz")?.value || "").trim() || localTz(),
          mode: $("ccFormMode")?.value || "web"
        };
        await req("/api/schedules", { method: "POST", body: JSON.stringify(body) });
        if ($("ccFormTitle")) $("ccFormTitle").value = "";
        if ($("ccFormPrompt")) $("ccFormPrompt").value = "";
        setTaskMsg("Scheduled task created.");
        await loadTasks();
      } catch (err) {
        setTaskMsg(err.message, err.code);
      } finally {
        btn.disabled = false;
      }
    });

    $("ccAgentForm")?.addEventListener("submit", e => {
      e.preventDefault();
      startResearchAgent();
    });
    $("ccAgentStop")?.addEventListener("click", () => stopAgent(activeAgentRunId));
    $("ccAgentOpenChat")?.addEventListener("click", e => {
      const id = Number(e.currentTarget.dataset.convId);
      if (id) openChat(id);
    });
  }

  async function open() {
    await Promise.all([loadTasks(), loadAgents()]);
    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadTasks();
        loadAgents();
      }
    }, 15000);
  }

  function close() {
    clearInterval(pollTimer);
    pollTimer = null;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.commandCentre = { open, close, loadTasks, loadAgents };
})();
