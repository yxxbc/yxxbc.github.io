/*
 * GitHub 仓库卡片：读取 data-repo，补全描述、语言、Star、Fork、协议与更新时间。
 * 优先 api.github.com（数据完整），失败时回退到 ungh.cc（无语言/协议）。
 * 结果缓存在 localStorage，6 小时内不重复请求。
 */
(function () {
    "use strict";

    var cards = document.querySelectorAll(".github-card[data-repo]");
    if (!cards.length) return;

    var TTL = 6 * 60 * 60 * 1000;
    var COLORS = {
        JavaScript: "#f1e05a",
        TypeScript: "#3178c6",
        Go: "#00ADD8",
        Python: "#3572A5",
        Rust: "#dea584",
        Java: "#b07219",
        "C++": "#f34b7d",
        C: "#555555",
        Shell: "#89e051",
        Svelte: "#ff3e00",
        Vue: "#41b883",
        HTML: "#e34c26",
        CSS: "#563d7c",
        Swift: "#F05138",
        Kotlin: "#A97BFF",
        Dart: "#00B4AB",
        PHP: "#4F5D95",
        Ruby: "#701516",
        Zig: "#ec915c"
    };

    function cacheGet(repo) {
        try {
            var raw = localStorage.getItem("gh-card:" + repo);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            if (!parsed || Date.now() - parsed.t > TTL) return null;
            return parsed.d;
        } catch (e) {
            return null;
        }
    }

    function cacheSet(repo, data) {
        try {
            localStorage.setItem("gh-card:" + repo, JSON.stringify({ t: Date.now(), d: data }));
        } catch (e) {
            /* 隐私模式或空间不足时忽略 */
        }
    }

    function formatCount(n) {
        if (typeof n !== "number") return "";
        if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
        return String(n);
    }

    function normalize(mode, raw, repo) {
        if (mode === "api") {
            return {
                description: raw.description || "",
                language: raw.language || "",
                stars: raw.stargazers_count,
                forks: raw.forks_count,
                license: raw.license ? (raw.license.spdx_id || raw.license.name) : "",
                updated: raw.pushed_at || raw.updated_at || ""
            };
        }
        var r = raw.repo || raw;
        return {
            description: r.description || "",
            language: "",
            stars: r.stars,
            forks: r.forks,
            license: "",
            updated: r.pushedAt || r.updatedAt || ""
        };
    }

    function fetchJson(url) {
        return fetch(url, { headers: { Accept: "application/vnd.github+json" } }).then(function (res) {
            if (!res.ok) throw new Error(String(res.status));
            return res.json();
        });
    }

    function load(repo) {
        var cached = cacheGet(repo);
        if (cached) return Promise.resolve(cached);
        return fetchJson("https://api.github.com/repos/" + repo)
            .then(function (data) {
                return normalize("api", data, repo);
            })
            .catch(function () {
                return fetchJson("https://ungh.cc/repos/" + repo).then(function (data) {
                    return normalize("ungh", data, repo);
                });
            })
            .then(function (data) {
                cacheSet(repo, data);
                return data;
            });
    }

    function render(card, data) {
        var desc = card.querySelector(".github-card-desc");
        if (desc) {
            if (data.description) desc.textContent = data.description;
            else desc.hidden = true;
        }

        var lang = card.querySelector(".github-meta-lang");
        if (lang && data.language) {
            lang.hidden = false;
            lang.querySelector(".github-lang-name").textContent = data.language;
            var dot = lang.querySelector(".github-lang-dot");
            dot.style.background = COLORS[data.language] || "#8b949e";
        }

        var stars = card.querySelector(".github-meta-stars");
        if (stars && typeof data.stars === "number") {
            stars.hidden = false;
            stars.querySelector(".github-stars-count").textContent = formatCount(data.stars);
            stars.title = data.stars + " stars";
        }

        var forks = card.querySelector(".github-meta-forks");
        if (forks && typeof data.forks === "number") {
            forks.hidden = false;
            forks.querySelector(".github-forks-count").textContent = formatCount(data.forks);
            forks.title = data.forks + " forks";
        }

        var license = card.querySelector(".github-meta-license");
        if (license && data.license) {
            license.hidden = false;
            license.textContent = data.license;
        }

        var updated = card.querySelector(".github-meta-updated");
        if (updated && data.updated) {
            updated.hidden = false;
            updated.textContent = "更新于 " + String(data.updated).slice(0, 10);
        }

        card.classList.add("github-card-loaded");
    }

    cards.forEach(function (card) {
        var repo = card.getAttribute("data-repo");
        if (!repo) return;
        load(repo)
            .then(function (data) {
                if (data) render(card, data);
            })
            .catch(function () {
                card.classList.add("github-card-fallback");
            });
    });
})();
