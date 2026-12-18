// Console for the MomsHerbs agents. Talks only to /api/ on the same site.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const status = (t, isError) => { const el = $('#status'); el.textContent = t; el.className = isError ? 'error' : 'quiet'; };
  async function call(method, path, body) {
    const res = await fetch(path, { method, credentials: 'same-origin', headers: method === 'POST' ? { 'content-type': 'application/json', 'x-mh': '1' } : {}, body: body ? JSON.stringify(body) : undefined });
    let data = null;
    try { data = await res.json(); } catch { throw new Error('The agents service is not reachable from this copy of the page.'); }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
    return data;
  }
  const RULE_WORDS = { auto: 'Runs alone', approval: 'Needs your approval', never: 'Never', unknown: 'Not listed: declined' };
  let rules = [];

  function renderProposal(p) {
    const label = (rules.find((r) => r.action === p.action) || {}).label || p.action;
    const params = p.params && typeof p.params === 'object' ? (p.params.reason || p.params.title || '') : '';
    let html = `<li><strong>${esc(label)}</strong> · <span class="status ${esc(p.status)}">${esc(p.status === 'done' ? 'done' : p.status)}</span> <span class="quiet">(${esc(RULE_WORDS[p.rule] || p.rule)})</span>`;
    if (params) html += `<br><span class="quiet">${esc(params)}</span>`;
    if (p.status === 'pending') html += `<div class="row"><button type="button" data-approve="${esc(p.id)}">Approve</button><button type="button" class="secondary" data-reject="${esc(p.id)}">Reject</button></div>`;
    if (p.result && p.status === 'done') html += `<pre tabindex="0" aria-label="Result">${esc(JSON.stringify(p.result, null, 2))}</pre>`;
    return html + '</li>';
  }

  function render(state) {
    const fs = state.findings;
    $('#findings').innerHTML = fs.length ? fs.map((f) => {
      const props = state.proposals.filter((p) => p.finding_id === f.id);
      return `<article class="finding"><h3><span class="sev ${esc(f.severity)}">${esc(f.severity)}</span>${esc(f.summary)}</h3><p>${esc(f.explanation)}</p>
        <p class="quiet">As of ${esc(f.as_of)} · found ${esc(f.created_at.slice(0, 16).replace('T', ' '))} UTC</p>${props.length ? `<ul class="proposals" aria-label="Proposed actions">${props.map(renderProposal).join('')}</ul>` : ''}</article>`;
    }).join('') : '<p class="quiet">No findings in this sandbox yet. Run the watcher.</p>';
    const direct = state.proposals.filter((p) => !p.finding_id);
    if (direct.length) $('#request-result').innerHTML = `<ul class="proposals">${direct.slice(0, 5).map(renderProposal).join('')}</ul>`;
    $('#scheduled').innerHTML = state.scheduled.length ? `<ul class="proposals">${state.scheduled.map((f) => `<li><span class="sev ${esc(f.severity)}">${esc(f.severity)}</span>${esc(f.summary)}</li>`).join('')}</ul>` : '<p class="quiet">The daily run has not happened yet, or found nothing.</p>';
    $('#audit').innerHTML = state.audit.length ? `<table><thead><tr><th scope="col">Time (UTC)</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">Detail</th></tr></thead><tbody>${state.audit.map((a) =>
      `<tr><td>${esc(a.at.slice(5, 19).replace('T', ' '))}</td><td>${esc(a.actor)}</td><td>${esc(a.event)}</td><td>${esc(summary(a.detail))}</td></tr>`).join('')}</tbody></table>` : '<p class="quiet">Nothing yet.</p>';
    const inp = $('#asof');
    if (state.data) { inp.min = state.data.from; inp.max = state.data.to; if (!inp.value) inp.value = state.data.to; }
  }
  const summary = (d) => !d ? '' : d.summary || d.text || d.explanation || (d.action ? `${d.action}${d.rule ? ' · ' + d.rule : ''}` : '') || (d.as_of ? `as of ${d.as_of}` : '') || (d.findings != null ? `${d.findings} finding(s)` : '');

  async function refresh() { render(await call('GET', '/api/state')); }

  function busy(form, on) { form.querySelectorAll('button').forEach((b) => { b.disabled = on; }); }

  async function init() {
    try {
      const policy = await call('GET', '/api/policy');
      rules = policy.rules;
      $('#rules').innerHTML = `<table><thead><tr><th scope="col">Action</th><th scope="col">Rule</th><th scope="col">Why</th></tr></thead><tbody>${rules.map((r) => `<tr><td>${esc(r.label)}</td><td>${esc(RULE_WORDS[r.rule])}</td><td>${esc(r.why)}</td></tr>`).join('')}<tr><td>Anything not listed</td><td>${RULE_WORDS.unknown}</td><td>Only listed actions can run.</td></tr></tbody></table>`;
      $('#action').innerHTML = rules.map((r) => `<option value="${esc(r.action)}">${esc(r.label)}</option>`).join('') + '<option value="delete_customers">Delete customers (not a listed action)</option>';
      $('#quota').textContent = `Up to ${policy.question_limit} questions a day from this browser.`;
      await refresh();
      status('');
    } catch (e) { status(e.message, true); }
  }

  $('#ask').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.currentTarget; busy(form, true);
    try {
      const a = await call('POST', '/api/ask', { question: $('#question').value });
      $('#answer').innerHTML = `<div class="answer${a.ok ? '' : ' declined'}"><p>${esc(a.text)}</p>${a.ok ? `<p class="meta">Definition: ${esc(a.definition)}<br>Source: ${esc(a.source)}. Read by the ${esc(a.plan.by || 'matcher')}.</p>` : ''}</div>`;
      await refresh();
    } catch (e) { $('#answer').innerHTML = `<p class="error">${esc(e.message)}</p>`; }
    busy(form, false);
  });
  document.querySelectorAll('.example').forEach((b) => b.addEventListener('click', () => { $('#question').value = b.textContent; $('#question').focus(); }));

  $('#watch').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.currentTarget; busy(form, true);
    try {
      const r = await call('POST', '/api/watch', { as_of: $('#asof').value });
      $('#watch-status').textContent = `${r.findings.length} finding(s) as of ${r.as_of}.`;
      await refresh();
    } catch (e) { $('#watch-status').textContent = e.message; }
    busy(form, false);
  });

  $('#request').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.currentTarget; busy(form, true);
    try { await call('POST', '/api/request', { action: $('#action').value }); await refresh(); }
    catch (e) { $('#request-result').innerHTML = `<p class="error">${esc(e.message)}</p>`; }
    busy(form, false);
  });

  document.addEventListener('click', async (ev) => {
    const id = ev.target.dataset && (ev.target.dataset.approve || ev.target.dataset.reject);
    if (!id) return;
    ev.target.disabled = true;
    try { await call('POST', `/api/proposals/${id}/${ev.target.dataset.approve ? 'approve' : 'reject'}`); await refresh(); }
    catch (e) { status(e.message, true); }
  });

  init();
})();
