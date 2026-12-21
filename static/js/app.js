document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".sport-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const sport = btn.dataset.sport;
            window.location.href = `/sport/${sport}`;
        });
    });

    document.querySelectorAll(".tab-btn").forEach((tab) => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".tab-btn").forEach((t) => t.classList.remove("active"));
            tab.classList.add("active");
            const section = tab.dataset.tab;
            const league = document.getElementById("hub-content")?.dataset.league;
            console.log(`Loaded ${league} -> ${section}`);
        });
    });

    document.getElementById("settings-btn")?.addEventListener("click", () => {
        console.log("Settings clicked");
    });
});
