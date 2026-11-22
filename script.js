
document.addEventListener("DOMContentLoaded", () => {

    const latestSection = document.getElementById("latest-news");

    let allNews = [];
    let currentCategory = "all";

    // Category aliases
    const aliases = {
        "জাতীয়": "জাতীয়",
        "জাতীয়": "জাতীয়",
        "খেলাধূলা": "খেলাধুলা",
        "খেলাধুলা": "খেলাধুলা",
        "sports": "খেলাধুলা",
        "education": "শিক্ষা",
        "national": "জাতীয়",
        "international": "আন্তর্জাতিক",
        "world": "আন্তর্জাতিক",
        "দেশ": "জাতীয়",
        "home": "all"
    };

    function normalize(value = "") {
        const text = String(value).trim();
        return aliases[text] || text;
    }

    // Safe HTML
    function escapeHTML(value = "") {
        return String(value).replace(/[&<>"']/g, c => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[c]);
    }

    // Detect News Category
    function detectCategory(item) {

        const original = normalize(item.category || "");

        const allowed = [
            "জাতীয়",
            "আন্তর্জাতিক",
            "শিক্ষা",
            "খেলাধুলা"
        ];

        if (allowed.includes(original)) {
            return original;
        }

        const text = (
            String(item.title || "") + " " +
            String(item.content || "")
        ).toLowerCase();

        const rules = [

            ["খেলাধুলা", [
                "ক্রিকেট", "ফুটবল", "বিশ্বকাপ",
                "আইপিএল", "বিপিএল", "ম্যাচ",
                "খেলোয়াড়", "গোল", "অলিম্পিক",
                "ক্রিকেটার", "টুর্নামেন্ট",
                "sports", "football", "cricket",
                "match", "player"
            ]],

            ["শিক্ষা", [
                "শিক্ষা", "বিশ্ববিদ্যালয়", "শিক্ষার্থী",
                "পরীক্ষা", "ভর্তি", "এসএসসি",
                "এইচএসসি", "শিক্ষক", "পাঠ্যবই",
                "education", "student", "university",
                "school", "college"
            ]],

            ["আন্তর্জাতিক", [
                "যুক্তরাষ্ট্র", "আমেরিকা", "ইসরায়েল",
                "ইরান", "জাতিসংঘ", "ইউক্রেন",
                "রাশিয়া", "চীন", "আন্তর্জাতিক",
                "মধ্যপ্রাচ্য", "বিদেশ", "পাকিস্তান",
                "ভারত", "ব্রিটেন", "ফ্রান্স",
                "জার্মানি", "জাপান",
                "international", "world", "foreign"
            ]],

            ["জাতীয়", [
                "বাংলাদেশ", "প্রধানমন্ত্রী", "মন্ত্রিসভা",
                "সংসদ", "নির্বাচন", "রাজনীতি",
                "সরকার", "মন্ত্রণালয়", "রাষ্ট্রপতি",
                "পুলিশ", "দুর্ঘটনা", "গ্রেপ্তার",
                "অগ্নিকাণ্ড", "হাসপাতাল", "নিহত",
                "আহত", "জাতীয়", "জাতীয়",
                "bangladesh", "national", "politics"
            ]]
        ];

        for (const [category, keywords] of rules) {
            if (keywords.some(word => text.includes(word))) {
                return category;
            }
        }

        // Default category for unclassified local news
        return "জাতীয়";
    }

    // Safe Image
    function safeImage(url) {
        try {
            const parsed = new URL(url);

            return ["http:", "https:"].includes(parsed.protocol)
                ? parsed.href : "";

        } catch {
            return "";
        }
    }

    // Safe Link
    function safeLink(url) {
        try {
            const parsed = new URL(url);

            return ["http:", "https:"].includes(parsed.protocol)
                ? parsed.href : "";

        } catch {
            return "";
        }
    }

    // Date Format
    function formatDate(date) {

        if (!date) return "তারিখ পাওয়া যায়নি";

        const parsed = new Date(date);

        if (isNaN(parsed.getTime())) {
            return "তারিখ পাওয়া যায়নি";
        }

        return parsed.toLocaleString("bn-BD", {
            dateStyle: "long",
            timeStyle: "short"
        });
    }

    // News Image
    function imageHTML(item, full = false) {

        const image = safeImage(item.image);

        if (!image) return "";

        return `
            <img
                class="${full ? "full-news-image" : "news-image"}"
                src="${escapeHTML(image)}"
                alt="${escapeHTML(item.title)}"
                loading="lazy"
                onerror="this.style.display='none'"
            >
        `;
    }

    // Display News
    function displayNews(news, heading) {

        latestSection.innerHTML = `
            <div class="section-heading">
                <h2>${escapeHTML(heading)}</h2>
                <p>দেশ ও বিশ্বের সর্বশেষ খবর এক ঠিকানায়</p>
            </div>

            <div id="news-container" class="news-container"></div>
        `;

        const container = document.getElementById("news-container");

        if (!news.length) {

            container.innerHTML = `
                <div class="empty-news">
                    <h2>কোনো সংবাদ পাওয়া যায়নি</h2>
                    <p>এই বিভাগে এখনো কোনো সংবাদ প্রকাশিত হয়নি।</p>
                </div>
            `;

            return;
        }

        container.innerHTML = news.map(item => {

            const description = String(item.content || "");

            return `
                <article class="news-card">

                    ${imageHTML(item)}

                    <div class="news-content">

                        <span class="news-category">
                            ${escapeHTML(detectCategory(item))}
                        </span>

                        <h3>${escapeHTML(item.title || "শিরোনাম নেই")}</h3>

                        <p>
                            ${escapeHTML(description.slice(0, 220))}
                            ${description.length > 220 ? "..." : ""}
                        </p>

                        <small>
                            ${escapeHTML(formatDate(
                                item.publishedAt || item.created_at
                            ))}
                        </small>

                        <p class="news-source">
                            সংবাদসূত্র:
                            ${escapeHTML(item.source || "দেশের খবর ২৪")}
                        </p>

                        <button class="read-more"
                            data-news-id="${escapeHTML(item.id)}">
                            বিস্তারিত পড়ুন →
                        </button>

                    </div>
                </article>
            `;

        }).join("");
    }

    // Update Navigation Active State
    function updateNavigation() {

        document.querySelectorAll(".nav-link[data-category]")
            .forEach(button => {

                button.classList.toggle(
                    "active",
                    normalize(button.dataset.category) === currentCategory
                );

            });
    }

    // Render Selected Category
    function renderCurrentCategory() {

        updateNavigation();

        if (currentCategory === "all") {

            displayNews(allNews, "আজকের সব সংবাদ");

            return;
        }

        const filtered = allNews.filter(item =>
            detectCategory(item) === currentCategory
        );

        displayNews(filtered, currentCategory + " সংবাদ");
    }

    // Full News Details
    function showFullNews(id) {

        const item = allNews.find(
            news => String(news.id) === String(id)
        );

        if (!item) return;

        const description = String(item.content || "");
        const sourceLink = safeLink(item.sourceUrl);

        latestSection.innerHTML = `

            <article class="full-news">

                <button id="back-to-news" class="read-more">
                    ← ফিরে যান
                </button>

                <p class="news-category">
                    ${escapeHTML(detectCategory(item))}
                </p>

                <h2>${escapeHTML(item.title || "শিরোনাম নেই")}</h2>

                <small>
                    ${escapeHTML(formatDate(
                        item.publishedAt || item.created_at
                    ))}
                </small>

                ${imageHTML(item, true)}

                <div class="full-news-content">
                    ${escapeHTML(description).replace(/\n/g, "<br>")}
                </div>

                <p class="news-source">
                    সংবাদসূত্র:
                    ${escapeHTML(item.source || "দেশের খবর ২৪")}
                </p>

                ${sourceLink ? `
                    <a class="read-more"
                       href="${escapeHTML(sourceLink)}"
                       target="_blank"
                       rel="noopener noreferrer">
                       মূল সংবাদটি পড়ুন →
                    </a>
                ` : ""}

            </article>
        `;

        document.getElementById("back-to-news")
            .addEventListener("click", renderCurrentCategory);

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });
    }

    // Load News From Server
    async function loadNews() {

        try {

            const response = await fetch(
                "/api/news?t=" + Date.now()
            );

            if (!response.ok) {
                throw new Error("API Error: " + response.status);
            }

            const data = await response.json();

            if (!Array.isArray(data)) {
                throw new Error("Invalid news data");
            }

            allNews = data;

            renderCurrentCategory();

        } catch (error) {

            console.error("News loading error:", error);

            latestSection.innerHTML = `
                <div class="empty-news">
                    <h2>সংবাদ লোড করা যাচ্ছে না!</h2>
                    <p>সার্ভার পরীক্ষা করে আবার চেষ্টা করো।</p>

                    <button onclick="location.reload()">
                        আবার চেষ্টা করো
                    </button>
                </div>
            `;
        }
    }

    // Category Button Click
    document.querySelectorAll(
        ".nav-link[data-category]"
    ).forEach(button => {

        button.addEventListener("click", () => {

            currentCategory = normalize(
                button.dataset.category || "all"
            );

            renderCurrentCategory();

            latestSection.scrollIntoView({
                behavior: "smooth"
            });

        });

    });

    // Read More Button
    document.addEventListener("click", event => {

        const button = event.target.closest("[data-news-id]");

        if (button) {
            showFullNews(button.dataset.newsId);
        }

    });

    // Footer Year
    const year = document.getElementById("year");

    if (year) {
        year.textContent = new Date().getFullYear();
    }

    // Initial Load
    loadNews();

    // Auto Refresh Every 2 Minutes
    setInterval(loadNews, 2 * 60 * 1000);

});
