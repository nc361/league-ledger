let cachedPlayers = [];
let cachedTeams = [];

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".sport-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            window.location.href = `/sport/${btn.dataset.sport}`;
        });
    });

    const hub = document.getElementById("hub-content");
    if (hub) {
        const league = hub.dataset.league;
        loadTab(league, "scores");

        document.querySelectorAll(".tab-btn").forEach((tab) => {
            tab.addEventListener("click", () => {
                document.querySelectorAll(".tab-btn").forEach((t) => t.classList.remove("active"));
                tab.classList.add("active");
                loadTab(league, tab.dataset.tab);
            });
        });
    }

    document.getElementById("settings-btn")?.addEventListener("click", () => {
        console.log("Settings clicked");
    });
});

async function loadTab(league, section, presetTeam = "") {
    const hub = document.getElementById("hub-content");
    hub.innerHTML = `<p class="placeholder-msg">Loading ${section}...</p>`;

    if (section === "scores") {
        const res = await fetch(`/api/${league}/scores`);
        const data = await res.json();
        renderScores(hub, data.games);
    } else if (section === "standings") {
        const res = await fetch(`/api/${league}/standings`);
        const data = await res.json();
        renderStandings(hub, data.teams);
    } else if (section === "teams") {
        const res = await fetch(`/api/${league}/teams`);
        const data = await res.json();
        cachedTeams = data.teams;
        renderTeams(hub, league, data.teams);
    } else if (section === "players") {
        const [pRes, tRes] = await Promise.all([
            fetch(`/api/${league}/players`),
            cachedTeams.length ? Promise.resolve(null) : fetch(`/api/${league}/teams`)
        ]);
        const pData = await pRes.json();
        cachedPlayers = pData.players;
        if (tRes) {
            const tData = await tRes.json();
            cachedTeams = tData.teams;
        }
        renderPlayersShell(hub, league, presetTeam);
    }
}

function renderScores(hub, games) {
    if (!games.length) {
        hub.innerHTML = `<div class="data-box"><p>No games scheduled in the current 3-day window.</p></div>`;
        return;
    }

    const cards = games.map((g) => {
        const [state, detail] = (g.status || "pre|Scheduled").split("|");
        const awayLogo = g.away_info?.logo_url ? `<img class="team-logo-sm" src="${g.away_info.logo_url}" alt="">` : "";
        const homeLogo = g.home_info?.logo_url ? `<img class="team-logo-sm" src="${g.home_info.logo_url}" alt="">` : "";
        const awayScore = g.away_score !== null ? g.away_score : "-";
        const homeScore = g.home_score !== null ? g.home_score : "-";

        return `
            <div class="data-box">
                <div class="data-box-header">
                    <span><strong>${detail || state.toUpperCase()}</strong></span>
                    <span>${g.broadcast || g.venue || ""}</span>
                </div>
                <div class="team-row">
                    <div class="team-ident">${awayLogo}<span>${g.away_team}</span></div>
                    <span class="score-num">${awayScore}</span>
                </div>
                <div class="team-row">
                    <div class="team-ident">${homeLogo}<span>${g.home_team}</span></div>
                    <span class="score-num">${homeScore}</span>
                </div>
            </div>
        `;
    }).join("");

    hub.innerHTML = `<div class="box-grid">${cards}</div>`;
}

function renderStandings(hub, teams) {
    if (!teams.length) {
        hub.innerHTML = `<div class="data-box"><p>No standings available yet.</p></div>`;
        return;
    }

    const groups = {};
    teams.forEach((t) => {
        const conf = t.conference || "League";
        groups[conf] = groups[conf] || [];
        groups[conf].push(t);
    });

    const boxes = Object.entries(groups).map(([conf, list]) => {
        const rows = list.map((t, i) => `
            <tr>
                <td>${t.playoff_seed || i + 1}</td>
                <td>
                    <div class="team-ident">
                        ${t.logo_url ? `<img class="team-logo-sm" src="${t.logo_url}" alt="">` : ""}
                        <span>${t.city} ${t.name}</span>
                    </div>
                </td>
                <td>${t.wins}-${t.losses}</td>
                <td>${Number(t.win_pct || 0).toFixed(3)}</td>
                <td>${t.streak || "-"}</td>
            </tr>
        `).join("");

        return `
            <div class="data-box">
                <div class="data-box-header"><strong>${conf}</strong></div>
                <table class="standings-table">
                    <thead>
                        <tr><th>#</th><th>Team</th><th>W-L</th><th>PCT</th><th>STRK</th></tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
    }).join("");

    hub.innerHTML = `<div class="standings-wrap">${boxes}</div>`;
}

function renderTeams(hub, league, teams) {
    const cards = teams.map((t) => `
        <div class="data-box player-card" data-team-code="${t.team_code}">
            <div class="data-box-header">
                <span>${t.conference || ""} &bull; Seed #${t.playoff_seed || "-"}</span>
                ${t.injured_count > 0 ? `<span class="injury-badge" title="${t.injured_count} injured player(s)">!</span>` : ""}
            </div>
            <div class="team-row">
                <div class="team-ident">
                    ${t.logo_url ? `<img class="team-logo-sm" src="${t.logo_url}" alt="">` : ""}
                    <span>${t.city} ${t.name}</span>
                </div>
                <strong>${t.wins}-${t.losses}</strong>
            </div>
            <div style="font-size:0.82rem; opacity:0.8;">
                Injured: ${t.injured_count} &bull; Click to view roster
            </div>
        </div>
    `).join("");

    hub.innerHTML = `<div class="box-grid">${cards}</div>`;

    hub.querySelectorAll("[data-team-code]").forEach((card) => {
        card.addEventListener("click", () => {
            const code = card.dataset.teamCode;
            document.querySelectorAll(".tab-btn").forEach((t) => t.classList.remove("active"));
            document.querySelector('.tab-btn[data-tab="players"]')?.classList.add("active");
            loadTab(league, "players", code);
        });
    });
}

function renderPlayersShell(hub, league, presetTeam = "") {
    const teamOptions = cachedTeams.map(
        (t) => `<option value="${t.team_code}" ${t.team_code === presetTeam ? "selected" : ""}>${t.team_code} - ${t.name}</option>`
    ).join("");

    const wnbaFilter = league === "wnba"
        ? `<label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer; font-weight:600;">
               <input id="rookies-only-toggle" type="checkbox"> Rookies Only
           </label>`
        : "";

    hub.innerHTML = `
        <div class="filter-bar">
            <input id="player-search" class="ledger-input" type="search" placeholder="Search player name or position...">
            <select id="team-filter" class="ledger-select">
                <option value="">All Teams</option>
                ${teamOptions}
            </select>
            <label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer; font-weight:600;">
                <input id="notes-only-toggle" type="checkbox"> Notes Only
            </label>
            <label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer; font-weight:600;">
                <input id="injured-only-toggle" type="checkbox"> Injured (!)
            </label>
            ${wnbaFilter}
        </div>
        <div id="players-grid" class="box-grid"></div>
    `;

    const applyFilters = () => {
        const q = document.getElementById("player-search").value.toLowerCase().trim();
        const team = document.getElementById("team-filter").value;
        const notesOnly = document.getElementById("notes-only-toggle").checked;
        const injOnly = document.getElementById("injured-only-toggle").checked;
        const rookiesOnly = document.getElementById("rookies-only-toggle")?.checked || false;

        const filtered = cachedPlayers.filter((p) => {
            if (team && p.team_code !== team) return false;
            if (notesOnly && !p.has_note) return false;
            if (injOnly && !p.injury_status) return false;
            if (rookiesOnly && (p.bio?.experience ?? 0) !== 0) return false;
            if (q && !p.full_name.toLowerCase().includes(q) && !(p.position || "").toLowerCase().includes(q)) return false;
            return true;
        });

        renderPlayerCards(document.getElementById("players-grid"), league, filtered);
    };

    document.getElementById("player-search").addEventListener("input", applyFilters);
    document.getElementById("team-filter").addEventListener("change", applyFilters);
    document.getElementById("notes-only-toggle").addEventListener("change", applyFilters);
    document.getElementById("injured-only-toggle").addEventListener("change", applyFilters);
    document.getElementById("rookies-only-toggle")?.addEventListener("change", applyFilters);

    applyFilters();
}

function renderPlayerCards(container, league, players) {
    if (!players.length) {
        container.innerHTML = `<div class="data-box"><p>No matching players found.</p></div>`;
        return;
    }

    container.innerHTML = players.slice(0, 120).map((p) => {
        const pos = p.overrides?.position || p.position || "-";
        const customRole = p.overrides?.role_tag || "";
        const injured = Boolean(p.injury_status);
        const expYears = p.bio?.experience ?? 0;
        const isRookie = expYears === 0;

        const lastCollegeGame = p.overrides?.last_college_game || p.bio?.last_college_game || "";
        const offseasonLeague = p.overrides?.offseason_league || p.bio?.offseason_league || "";

        const teammatesInjured = cachedPlayers.filter(
            (tm) => tm.team_code === p.team_code && tm.injury_status && tm.player_ext_id !== p.player_ext_id
        );

        let wnbaHeaderBadge = "";
        let wnbaWorkloadBlock = "";

        if (league === "wnba") {
            if (isRookie) {
                wnbaHeaderBadge = `<span class="pos-pill" style="background:#065f46; color:#ecfdf5;">ROOKIE</span>`;
                wnbaWorkloadBlock = `
                    <div style="background:rgba(6,95,70,0.22); padding:0.5rem; border-radius:6px; border:1px solid rgba(255,255,255,0.12);">
                        <div><strong>Rookie (${p.bio?.college || "College"}):</strong> Last College Game: <strong>${lastCollegeGame || "Not set"}</strong></div>
                        <div class="inline-edit-row" style="margin-top:0.4rem;">
                            <input class="ledger-input override-input" data-pid="${p.player_ext_id}" data-field="last_college_game" placeholder="Last college game (e.g. Apr 6, 2026)" value="${lastCollegeGame}">
                            <button class="neutral-btn mini-btn save-override-btn" data-pid="${p.player_ext_id}" data-field="last_college_game" type="button">Save Date</button>
                        </div>
                    </div>
                `;
            } else {
                if (offseasonLeague) {
                    wnbaHeaderBadge = `<span class="pos-pill" style="background:#92400e; color:#fef3c7;">${offseasonLeague}</span>`;
                }
                wnbaWorkloadBlock = `
                    <div style="background:rgba(146,64,14,0.2); padding:0.5rem; border-radius:6px; border:1px solid rgba(255,255,255,0.12);">
                        <div><strong>Off-Season / Unrivaled Workload:</strong> <strong>${offseasonLeague || "None logged"}</strong></div>
                        <div class="inline-edit-row" style="margin-top:0.4rem;">
                            <input class="ledger-input override-input" data-pid="${p.player_ext_id}" data-field="offseason_league" placeholder="e.g. Unrivaled, Turkey, EuroLeague" value="${offseasonLeague}">
                            <button class="neutral-btn mini-btn save-override-btn" data-pid="${p.player_ext_id}" data-field="offseason_league" type="button">Save Workload</button>
                        </div>
                    </div>
                `;
            }
        }

        return `
            <div class="data-box player-card" data-pid="${p.player_ext_id}">
                <div class="data-box-header">
                    <span><strong>${p.team_code}</strong> #${p.jersey_number || "-"}</span>
                    <div class="badge-row">
                        ${wnbaHeaderBadge}
                        ${p.has_note ? `<span class="note-pill">NOTE</span>` : ""}
                        ${injured ? `<span class="injury-badge" title="${p.injury_status}: ${p.injury_detail}">!</span>` : ""}
                        <span class="pos-pill">${pos}</span>
                    </div>
                </div>
                <div class="team-row">
                    <strong>${p.full_name}</strong>
                    <span style="font-size:0.82rem; opacity:0.8;">${customRole}</span>
                </div>
                <div class="player-detail-box hidden" id="detail-${p.player_ext_id}">
                    <div>
                        <strong>Bio:</strong> ${p.bio?.display_height || "-"} &bull; ${p.bio?.display_weight || "-"} &bull; Age ${p.bio?.age || "-"} &bull; ${isRookie ? "Rookie" : `Exp ${expYears} yr`}
                    </div>
                    ${wnbaWorkloadBlock}
                    ${injured ? `<div style="color:#fca5a5;"><strong>Injury (${p.injury_status}):</strong> ${p.injury_detail}</div>` : ""}
                    <div>
                        <strong>Team Health (${p.team_code} Out/Quest):</strong>
                        ${teammatesInjured.length ? teammatesInjured.map((t) => `${t.full_name} (${t.injury_status})`).join(", ") : "All teammates healthy"}
                    </div>
                    <div class="inline-edit-row">
                        <input class="ledger-input override-input" data-pid="${p.player_ext_id}" data-field="role_tag" placeholder="Custom role/tag (e.g. 6th Man, Starter)" value="${customRole}">
                        <button class="neutral-btn mini-btn save-override-btn" data-pid="${p.player_ext_id}" data-field="role_tag" type="button">Save Tag</button>
                    </div>
                    <div>
                        <label style="font-size:0.8rem; font-weight:700;">Scouting Note (120 words max):</label>
                        <textarea class="ledger-textarea note-input" data-pid="${p.player_ext_id}" rows="3" style="width:100%; margin-top:0.25rem;" placeholder="Add personal scouting notes...">${p.note_text || ""}</textarea>
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:0.35rem;">
                            <span class="word-counter" id="wc-${p.player_ext_id}" style="font-size:0.78rem; opacity:0.75;">${p.note_text ? p.note_text.trim().split(/\s+/).length : 0}/120 words</span>
                            <button class="neutral-btn mini-btn save-note-btn" data-pid="${p.player_ext_id}" type="button">Save Note</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join("");

    container.querySelectorAll(".player-card").forEach((card) => {
        card.addEventListener("click", (e) => {
            if (e.target.closest("input, textarea, button")) return;
            const pid = card.dataset.pid;
            document.getElementById(`detail-${pid}`)?.classList.toggle("hidden");
        });
    });

    container.querySelectorAll(".save-override-btn").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
            e.stopPropagation();
            const pid = btn.dataset.pid;
            const field = btn.dataset.field || "role_tag";
            const input = container.querySelector(`.override-input[data-pid="${pid}"][data-field="${field}"]`);
            const originalLabel = btn.textContent;
            await fetch(`/api/${league}/players/${pid}/override`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ field_name: field, field_value: input.value })
            });
            const target = cachedPlayers.find((x) => x.player_ext_id === pid);
            if (target) {
                target.overrides = target.overrides || {};
                target.overrides[field] = input.value.trim();
            }
            btn.textContent = "Saved!";
            setTimeout(() => (btn.textContent = originalLabel), 1200);
        });
    });

    container.querySelectorAll(".save-note-btn").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
            e.stopPropagation();
            const pid = btn.dataset.pid;
            const textarea = container.querySelector(`.note-input[data-pid="${pid}"]`);
            const res = await fetch(`/api/${league}/players/${pid}/note`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ note_text: textarea.value })
            });
            const data = await res.json();
            textarea.value = data.note_text;
            document.getElementById(`wc-${pid}`).textContent = `${data.word_count}/120 words`;
            const target = cachedPlayers.find((x) => x.player_ext_id === pid);
            if (target) {
                target.note_text = data.note_text;
                target.has_note = data.word_count > 0;
            }
            btn.textContent = "Saved!";
            setTimeout(() => (btn.textContent = "Save Note"), 1200);
        });
    });
}
