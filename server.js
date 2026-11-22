
const express = require("express");
const cors = require("cors");
const path = require("path");
const Parser = require("rss-parser");
const db = require("./database");

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const parser = new Parser({
    timeout: 15000,
    headers: {
        "User-Agent": "DesherKhobor24/1.0 RSS Reader"
    },
    customFields: {
        item: [
            "content:encoded",
            "media:content",
            "media:thumbnail",
            "dc:creator"
        ]
    }
});

// ===================================
// DATABASE MIGRATION
// ===================================

function addColumnIfMissing(name, definition) {
    const columns = db.prepare("PRAGMA table_info(news)").all();

    if (!columns.some(column => column.name === name)) {
        db.exec(`ALTER TABLE news ADD COLUMN ${definition}`);
    }
}

addColumnIfMissing("source", "source TEXT");
addColumnIfMissing("source_url", "source_url TEXT");
addColumnIfMissing("published_at", "published_at TEXT");

db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS unique_news_source_url
    ON news(source_url)
    WHERE source_url IS NOT NULL AND source_url != '';
`);

console.log("Database Ready!");

// ===================================
// RSS SOURCES
// ===================================

const feeds = [
    {
        name: "প্রথম আলো",
        url: "https://www.prothomalo.com/feed/"
    },
    {
        name: "জাগো নিউজ",
        url: "https://www.jagonews24.com/rss/rss.xml"
    },
    {
        name: "যুগান্তর",
        url: "https://www.jugantor.com/feed/rss.xml"
    },
    {
        name: "কালের কণ্ঠ",
        url: "https://www.kalerkantho.com/rss.xml"
    },
    {
        name: "বাংলা নিউজ ২৪",
        url: "https://www.banglanews24.com/rss/rss.xml"
    },
    {
        name: "bdnews24",
        url: "https://bdnews24.com/?widgetName=rssfeed&widgetId=1150&getXmlFeed=true"
    },
    {
        name: "The Daily Star",
        url: "https://www.thedailystar.net/frontpage/rss.xml"
    },
    {
        name: "BD24Live",
        url: "https://www.bd24live.com/feed"
    }
];

// ===================================
// CATEGORY DETECTION
// ===================================

function detectCategory(title, content, sourceCategory = "") {

    const text = (
        String(title || "") + " " +
        String(content || "") + " " +
        String(sourceCategory || "")
    ).toLowerCase();

    const rules = [
        {
            category: "খেলাধুলা",
            words: [
                "ক্রিকেট", "ফুটবল", "বিশ্বকাপ",
                "আইপিএল", "বিপিএল", "ম্যাচ",
                "খেলোয়াড়", "খেলাধুলা", "গোল",
                "অলিম্পিক", "ক্রিকেটার", "টুর্নামেন্ট",
                "sports", "football", "cricket",
                "match", "player", "olympic"
            ]
        },
        {
            category: "শিক্ষা",
            words: [
                "শিক্ষা", "বিশ্ববিদ্যালয়", "শিক্ষার্থী",
                "পরীক্ষা", "ভর্তি", "এসএসসি",
                "এইচএসসি", "শিক্ষক", "পাঠ্যবই",
                "education", "student", "university",
                "school", "college", "admission"
            ]
        },
        {
            category: "আন্তর্জাতিক",
            words: [
                "যুক্তরাষ্ট্র", "আমেরিকা", "ইসরায়েল",
                "ইরান", "জাতিসংঘ", "ইউক্রেন",
                "রাশিয়া", "চীন", "আন্তর্জাতিক",
                "মধ্যপ্রাচ্য", "বিদেশ", "পাকিস্তান",
                "ব্রিটেন", "ফ্রান্স", "জার্মানি",
                "জাপান", "international", "world news",
                "foreign", "united states"
            ]
        }
    ];

    for (const rule of rules) {
        if (rule.words.some(word => text.includes(word))) {
            return rule.category;
        }
    }

    return "জাতীয়";
}

// ===================================
// CLEAN RSS CONTENT
// ===================================

function cleanHTML(value = "") {

    return String(value)
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&#(\d+);/g, (_, n) =>
            String.fromCharCode(Number(n))
        )
        .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
            String.fromCharCode(parseInt(n, 16))
        )
        .replace(/\s+/g, " ")
        .trim();
}

// ===================================
// EXTRACT IMAGE
// ===================================

function getImage(item) {

    let image =
        item.enclosure?.url ||
        item["media:content"]?.$?.url ||
        item["media:thumbnail"]?.$?.url ||
        "";

    if (!image) {
        const html =
            item["content:encoded"] ||
            item.content ||
            item.description ||
            "";

        const match = html.match(
            /<img[^>]+src=["']([^"']+)["']/i
        );

        if (match) image = match[1];
    }

    try {
        const url = new URL(image);

        if (["http:", "https:"].includes(url.protocol)) {
            return url.href;
        }
    } catch {}

    return "";
}

// ===================================
// SAVE RSS NEWS
// ===================================

async function loadFeed(feed) {

    try {

        const result = await parser.parseURL(feed.url);

        let saved = 0;

        for (const item of (result.items || [])) {

            const title = cleanHTML(item.title || "");

            const sourceUrl = String(item.link || "").trim();

            if (!title || !sourceUrl) continue;

            try {
                const url = new URL(sourceUrl);

                if (!["http:", "https:"].includes(url.protocol)) {
                    continue;
                }
            } catch {
                continue;
            }

            // Get the most detailed available RSS text
            const content = cleanHTML(
                item["content:encoded"] ||
                item.content ||
                item.contentSnippet ||
                item.description ||
                item.summary ||
                ""
            );

            const image = getImage(item);

            const publishedAt =
                item.isoDate ||
                item.pubDate ||
                new Date().toISOString();

            const category = detectCategory(
                title,
                content,
                (item.categories || []).join(" ")
            );

            // Avoid duplicate news
            const exists = db.prepare(`
                SELECT id FROM news
                WHERE source_url = ? OR title = ?
                LIMIT 1
            `).get(sourceUrl, title);

            if (exists) continue;

            db.prepare(`
                INSERT INTO news (
                    title,
                    category,
                    content,
                    image,
                    source,
                    source_url,
                    published_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(
                title,
                category,
                content || "বিস্তারিত জানতে মূল সংবাদটি পড়ুন।",
                image,
                feed.name,
                sourceUrl,
                publishedAt
            );

            saved++;
        }

        console.log(
            `RSS Loaded: ${feed.name} | New News: ${saved}`
        );

    } catch (error) {

        console.log(
            `RSS Failed: ${feed.name} | ${error.message}`
        );
    }
}

// ===================================
// LOAD ALL RSS FEEDS
// ===================================

let isLoadingFeeds = false;

async function refreshAllFeeds() {

    if (isLoadingFeeds) return;

    isLoadingFeeds = true;

    console.log("Checking RSS News...");

    try {

        await Promise.allSettled(
            feeds.map(feed => loadFeed(feed))
        );

        console.log("RSS Update Finished!");

    } finally {
        isLoadingFeeds = false;
    }
}

// ===================================
// SERVER STATUS
// ===================================

app.get("/api/status", (req, res) => {

    const total = db.prepare(
        "SELECT COUNT(*) AS total FROM news"
    ).get();

    res.json({
        status: "Online",
        website: "দেশের খবর ২৪",
        totalNews: total.total,
        rssSources: feeds.length,
        message: "Desher Khobor 24 Server Running!"
    });
});

// ===================================
// GET NEWS
// ===================================

app.get("/api/news", (req, res) => {

    try {

        const allNews = db.prepare(`
            SELECT
                id,
                title,
                category,
                content,
                image,
                created_at,
                source,
                source_url,
                published_at
            FROM news
            ORDER BY
                COALESCE(published_at, created_at) DESC,
                id DESC
            LIMIT 500
        `).all();

        const formattedNews = allNews.map(news => ({
            ...news,
            sourceUrl: news.source_url,
            publishedAt: news.published_at
        }));

        res.json(formattedNews);

    } catch (error) {

        console.error("News Error:", error);

        res.status(500).json({
            error: "News load failed"
        });
    }
});

// ===================================
// MANUAL RSS UPDATE
// ===================================

app.post("/api/refresh-news", async (req, res) => {

    if (isLoadingFeeds) {
        return res.json({
            success: true,
            message: "RSS update already running."
        });
    }

    refreshAllFeeds();

    res.json({
        success: true,
        message: "RSS update started."
    });
});

// ===================================
// ADD NEWS MANUALLY
// ===================================

app.post("/api/news", (req, res) => {

    try {

        const { title, category, content, image } = req.body;

        if (!title || !category || !content) {
            return res.status(400).json({
                error: "Title, category and content required"
            });
        }

        const result = db.prepare(`
            INSERT INTO news (title, category, content, image, source)
            VALUES (?, ?, ?, ?, ?)
        `).run(
            title,
            category,
            content,
            image || "",
            "দেশের খবর ২৪"
        );

        res.json({
            success: true,
            id: result.lastInsertRowid
        });

    } catch (error) {

        console.error("Publish Error:", error);

        res.status(500).json({
            error: "News publish failed"
        });
    }
});

// ===================================
// START SERVER
// ===================================

app.listen(PORT, () => {

    console.log("--------------------------------");
    console.log("       দেশের খবর ২৪");
    console.log("      DESHER KHOBOR 24");
    console.log(` http://localhost:${PORT}`);
    console.log("--------------------------------");

    // First RSS update
    refreshAllFeeds();

    // Automatic update every 10 minutes
    setInterval(refreshAllFeeds, 10 * 60 * 1000);
});
