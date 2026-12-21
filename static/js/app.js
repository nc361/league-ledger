let cachedPlayers = [];
let cachedTeams = [];
let cachedGames = [];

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

function renderPlayoffBadge(badgeText) {
    if (!badgeText) return "";
    let cls = "playoff-zero";
    let label = badgeText;
    if (badgeText === "GREEN P") { cls = "playoff-green"; label = "P"; }
    else if (badgeText === "YELLOW P") { cls = "playoff-yellow"; label = "P"; }
    else if (badgeText === "RED P") { cls = "playoff-red"; label = "P"; }
    else if (badgeText === "0 P") { cls = "playoff-zero"; label = "0 P"; }
    return `<span class="playoff-badge ${cls}" title="Playoff Odds: ${badgeText}">${label}</span>`;
}

async function loadTab(league, section, presetTeam = "", presetQuery = "") {
    const hub = document.getElementById("hub-content");
    hub.innerHTML = `<p class="placeholder-msg">Loading ${section}...</p>`;

    if (section === "scores") {
        const requests = [fetch(`/api/${league}/scores`)];
        if (league === "nfl" && !cachedPlayers.length) {
            requests.push(fetch(`/api/${league}/players`));
        }
        const [sRes, pRes] = await Promise.all(requests);
        const sData = await sRes.json();
        cachedGames = sData.games;
        if (pRes) {
            const pData = await pRes.json();
            cachedPlayers = pData.players;
        }
        renderScores(hub, league, cachedGames);
    } else if (section === "standings") {
        const res = await fetch(`/api/${league}/standings`);
        const data = await res.json();
        renderStandings(hub, league, data.teams);
    } else if (section === "teams") {
        const res = await fetch(`/api/${league}/teams`);
        const data = await res.json();
        cachedTeams = data.teams;
        renderTeams(hub, league, data.teams);
    } else if (section === "players") {
        const requests = [
            fetch(`/api/${league}/players`),
            cachedTeams.length ? Promise.resolve(null) : fetch(`/api/${league}/teams`),
            league === "nfl" && !cachedGames.length ? fetch(`/api/${league}/scores`) : Promise.resolve(null)
        ];
        const [pRes, tRes, gRes] = await Promise.all(requests);
        const pData = await pRes.json();
        cachedPlayers = pData.players;
        if (tRes) {
            const tData = await tRes.json();
            cachedTeams = tData.teams;
        }
        if (gRes) {
            const gData = await gRes.json();
            cachedGames = gData.games;
        }
        renderPlayersShell(hub, league, presetTeam, presetQuery);
    }
}

function renderScores(hub, league, games) {
    if (!games.length) {
        hub.innerHTML = `<div class="data-box"><p>No games scheduled in the current window.</p></div>`;
        return;
    }

    const weekBanner = league === "nfl" && games[0]?.meta?.week
        ? `<div class="data-box" style="margin-bottom:1rem; flex-direction:row; justify-content:space-between; align-items:center;">
               <strong>NFL Week ${games[0].meta.week} Pick'em & Matchup Slate</strong>
               <span style="font-size:0.85rem; opacity:0.85;">Click any matchup card to inspect injuries & rosters</span>
           </div>`
        : "";

    const cards = games.map((g, idx) => {
        const [state, detail] = (g.status || "pre|Scheduled").split("|");
        const awayLogo = g.away_info?.logo_url ? `<img class="team-logo-sm" src="${g.away_info.logo_url}" alt="">` : "";
        const homeLogo = g.home_info?.logo_url ? `<img class="team-logo-sm" src="${g.home_info.logo_url}" alt="">` : "";
        const awayScore = g.away_score !== null ? g.away_score : "-";
        const homeScore = g.home_score !== null ? g.home_score : "-";

        const awayP = league === "nfl" ? renderPlayoffBadge(g.away_info?.stats?.playoff_badge) : "";
        const homeP = league === "nfl" ? renderPlayoffBadge(g.home_info?.stats?.playoff_badge) : "";

        const lineInfo = g.meta?.spread || g.meta?.over_under
            ? `<span style="font-size:0.8rem; font-weight:700;">${[g.meta.spread, g.meta.over_under].filter(Boolean).join(" | ")}</span>`
            : "";

        const weatherLine = league === "nfl"
            ? `<div style="display:flex; justify-content:space-between; font-size:0.8rem; opacity:0.85;">
                   <span>${g.venue || ""}</span>
                   <span>Weather: <strong>${g.meta?.weather || "N/A"}</strong></span>
               </div>`
            : "";

        const awayInj = cachedPlayers.filter((p) => p.team_code === g.away_team && p.injury_status);
        const homeInj = cachedPlayers.filter((p) => p.team_code === g.home_team && p.injury_status);

        const expandableDrawer = league === "nfl"
            ? `<div class="player-detail-box hidden" id="matchup-${idx}">
                   <div><strong>${g.away_team} Injuries:</strong> ${awayInj.length ? awayInj.map((p) => `${p.full_name} (${p.position} - ${p.injury_status})`).join(", ") : "None listed"}</div>
                   <div><strong>${g.home_team} Injuries:</strong> ${homeInj.length ? homeInj.map((p) => `${p.full_name} (${p.position} - ${p.injury_status})`).join(", ") : "None listed"}</div>
                   <div class="chip-wrap" style="margin-top:0.25rem;">
                       <button class="rel-chip open-team-roster" data-team="${g.away_team}" type="button">View ${g.away_team} Roster &rarr;</button>
                       <button class="rel-chip open-team-roster" data-team="${g.home_team}" type="button">View ${g.home_team} Roster &rarr;</button>
                   </div>
               </div>`
            : "";

        return `
            <div class="data-box ${league === "nfl" ? "player-card matchup-card" : ""}" data-matchup-idx="${idx}">
                <div class="data-box-header">
                    <span><strong>${detail || state.toUpperCase()}</strong></span>
                    <span>${lineInfo || g.broadcast || g.venue || ""}</span>
                </div>
                <div class="team-row">
                    <div class="team-ident">${awayLogo}<span>${g.away_team}</span>${awayP}</div>
                    <span class="score-num">${awayScore}</span>
                </div>
                <div class="team-row">
                    <div class="team-ident">${homeLogo}<span>${g.home_team}</span>${homeP}</div>
                    <span class="score-num">${homeScore}</span>
                </div>
                ${weatherLine}
                ${expandableDrawer}
            </div>
        `;
    }).join("");

    hub.innerHTML = `${weekBanner}<div class="box-grid">${cards}</div>`;

    if (league === "nfl") {
        hub.querySelectorAll(".matchup-card").forEach((card) => {
            card.addEventListener("click", (e) => {
                if (e.target.closest("button")) return;
                const idx = card.dataset.matchupIdx;
                document.getElementById(`matchup-${idx}`)?.classList.toggle("hidden");
            });
        });

        hub.querySelectorAll(".open-team-roster").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                const code = btn.dataset.team;
                document.querySelectorAll(".tab-btn").forEach((t) => t.classList.remove("active"));
                document.querySelector('.tab-btn[data-tab="players"]')?.classList.add("active");
                loadTab(league, "players", code);
            });
        });
    }
}

function renderStandings(hub, league, teams) {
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
        const rows = list.map((t, i) => {
            const pBadge = league === "nfl" ? renderPlayoffBadge(t.stats?.playoff_badge) : "";
            const rec = t.ties ? `${t.wins}-${t.losses}-${t.ties}` : `${t.wins}-${t.losses}`;
            return `
                <tr>
                    <td>${t.playoff_seed || i + 1}</td>
                    <td>
                        <div class="team-ident">
                            ${t.logo_url ? `<img class="team-logo-sm" src="${t.logo_url}" alt="">` : ""}
                            <span>${t.city} ${t.name}</span>
                            ${pBadge}
                        </div>
                    </td>
                    <td>${rec}</td>
                    <td>${Number(t.win_pct || 0).toFixed(3)}</td>
                    <td>${t.streak || "-"}</td>
                </tr>
            `;
        }).join("");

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
    const cards = teams.map((t) => {
        const pBadge = league === "nfl" ? renderPlayoffBadge(t.stats?.playoff_badge) : "";
        const rec = t.ties ? `${t.wins}-${t.losses}-${t.ties}` : `${t.wins}-${t.losses}`;
        return `
            <div class="data-box player-card" data-team-code="${t.team_code}">
                <div class="data-box-header">
                    <span>${t.conference || ""} ${t.division ? `(${t.division})` : ""} &bull; Seed #${t.playoff_seed || "-"}</span>
                    <div class="badge-row">
                        ${pBadge}
                        ${t.injured_count > 0 ? `<span class="injury-badge" title="${t.injured_count} injured player(s)">!</span>` : ""}
                    </div>
                </div>
                <div class="team-row">
                    <div class="team-ident">
                        ${t.logo_url ? `<img class="team-logo-sm" src="${t.logo_url}" alt="">` : ""}
                        <span>${t.city} ${t.name}</span>
                    </div>
                    <strong>${rec}</strong>
                </div>
                <div style="font-size:0.82rem; opacity:0.8;">
                    Injured: ${t.injured_count} &bull; Click to view roster
                </div>
            </div>
        `;
    }).join("");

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

function renderPlayersShell(hub, league, presetTeam = "", presetQuery = "") {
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
            <input id="player-search" class="ledger-input" type="search" placeholder="Search player name or position..." value="${presetQuery}">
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

function buildNflRelationalAndWeatherBlock(p) {
    const pos = (p.overrides?.position || p.position || "").toUpperCase();
    const teamRoster = cachedPlayers.filter((tm) => tm.team_code === p.team_code && tm.player_ext_id !== p.player_ext_id);

    const qbs = teamRoster.filter((tm) => (tm.position || "").toUpperCase() === "QB");
    const catchers = teamRoster.filter((tm) => ["WR", "TE"].includes((tm.position || "").toUpperCase()));
    const oline = teamRoster.filter((tm) => ["OT", "OG", "C", "G", "T", "OL"].includes((tm.position || "").toUpperCase()));

    const renderChips = (list, limit = 8) => {
        if (!list.length) return `<span style="opacity:0.7; font-size:0.8rem;">None listed</span>`;
        return list.slice(0, limit).map(
            (x) => `<button class="rel-chip jump-player-btn" data-name="${x.full_name}" data-team="${x.team_code}" type="button">${x.full_name} (${x.position}${x.injury_status ? " !" : ""})</button>`
        ).join("");
    };

    let relHtml = "";
    if (pos === "QB") {
        relHtml = `
            <div class="rel-box">
                <div><strong>Pass-Catcher Tree (WR/TE):</strong></div>
                <div class="chip-wrap">${renderChips(catchers, 10)}</div>
                <div style="margin-top:0.25rem;"><strong>Offensive Line:</strong></div>
                <div class="chip-wrap">${renderChips(oline, 8)}</div>
            </div>
        `;
    } else if (["WR", "TE"].includes(pos)) {
        relHtml = `
            <div class="rel-box">
                <div><strong>Quarterback(s):</strong></div>
                <div class="chip-wrap">${renderChips(qbs, 4)}</div>
            </div>
        `;
    } else if (pos === "RB" || pos === "FB") {
        relHtml = `
            <div class="rel-box">
                <div><strong>Quarterback(s):</strong></div>
                <div class="chip-wrap">${renderChips(qbs, 4)}</div>
                <div style="margin-top:0.25rem;"><strong>Offensive Line:</strong></div>
                <div class="chip-wrap">${renderChips(oline, 8)}</div>
            </div>
        `;
    }

    const nextGame = cachedGames.find((g) => g.home_team === p.team_code || g.away_team === p.team_code);
    const isIndoor = nextGame?.meta?.indoor ?? false;
    const weatherLabel = isIndoor ? "N/A" : (nextGame?.meta?.weather || "Outdoor TBD");
    const weatherSplits = p.overrides?.weather_splits || "";

    const weatherHtml = `
        <div class="rel-box">
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <span><strong>Upcoming Game Weather:</strong></span>
                <span class="weather-pill ${isIndoor ? "indoor" : "toggle-weather-splits"}" data-pid="${p.player_ext_id}">${weatherLabel}</span>
            </div>
            ${!isIndoor ? `
                <div class="hidden" id="wsplits-${p.player_ext_id}" style="margin-top:0.35rem;">
                    <div style="font-size:0.8rem; opacity:0.85;">Historical outdoor condition notes: <strong>${weatherSplits || "None saved"}</strong></div>
                    <div class="inline-edit-row" style="margin-top:0.3rem;">
                        <input class="ledger-input override-input" data-pid="${p.player_ext_id}" data-field="weather_splits" placeholder="e.g. Strong in wind/cold, struggles in rain" value="${weatherSplits}">
                        <button class="neutral-btn mini-btn save-override-btn" data-pid="${p.player_ext_id}" data-field="weather_splits" type="button">Save Weather</button>
                    </div>
                </div>
            ` : ""}
        </div>
    `;

    return relHtml + weatherHtml;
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

        const nflBlock = league === "nfl" ? buildNflRelationalAndWeatherBlock(p) : "";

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
                    ${nflBlock}
                    ${injured ? `<div style="color:#fca5a5;"><strong>Injury (${p.injury_status}):</strong> ${p.injury_detail}</div>` : ""}
                    <div>
                        <strong>Team Health (${p.team_code} Out/Quest):</strong>
                        ${teammatesInjured.length ? teammatesInjured.map((t) => `${t.full_name} (${t.injury_status})`).join(", ") : "All teammates healthy"}
                    </div>
                    <div class="inline-edit-row">
                        <input class="ledger-input override-input" data-pid="${p.player_ext_id}" data-field="role_tag" placeholder="Custom role/tag (e.g. Starter, WR1)" value="${customRole}">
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
            if (e.target.closest("input, textarea, button, .toggle-weather-splits")) return;
            const pid = card.dataset.pid;
            document.getElementById(`detail-${pid}`)?.classList.toggle("hidden");
        });
    });

    container.querySelectorAll(".toggle-weather-splits").forEach((pill) => {
        pill.addEventListener("click", (e) => {
            e.stopPropagation();
            const pid = pill.dataset.pid;
            document.getElementById(`wsplits-${pid}`)?.classList.toggle("hidden");
        });
    });

    container.querySelectorAll(".jump-player-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const searchInput = document.getElementById("player-search");
            const teamSelect = document.getElementById("team-filter");
            if (teamSelect) teamSelect.value = btn.dataset.team;
            if (searchInput) {
                searchInput.value = btn.dataset.name;
                searchInput.dispatchEvent(new Event("input"));
            }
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
