
const express = require("express");
const cors = require("cors");
const Parser = require("rss-parser");
const db = require("./database");

const app = express();

// Render will assign PORT automatically.
// Local computer uses port 3000.
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.static(__dirname));

const parser = new Parser({
    timeout: 20000,
    headers: {
        "User-Agent":
            "Mozilla/5.0 (compatible; DesherKhobor24/1.0; RSS Reader)"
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
        console.log(`Added database column: ${name}`);
    }
}

addColumnIfMissing("source", "source TEXT");
addColumnIfMissing("source_url", "source_url TEXT");
addColumnIfMissing("published_at", "published_at TEXT");

try {
    db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS unique_news_source_url
        ON news(source_url)
        WHERE source_url IS NOT NULL
        AND source_url != '';
    `);
} catch (error) {
    console.log("Index setup skipped:", error.message);
}

console.log("Database Ready!");

// ===================================
// RSS FEEDS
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
        name: "BD24Live",
        url: "https://www.bd24live.com/feed"
    },
    {
        name: "সমকাল",
        url: "https://samakal.com/feed"
    },
    {
        name: "ঢাকা ট্রিবিউন",
        url: "https://www.dhakatribune.com/feed/"
    },
    {
        name: "The Business Standard",
        url: "https://www.tbsnews.net/tbs-rss"
    },
    {
        name: "ঢাকা পোস্ট",
        url: "https://www.dhakapost.com/feed"
    },
    {
        name: "বাংলা ট্রিবিউন",
        url: "https://www.banglatribune.com/feed"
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
                "ক্রিকেট", "ফুটবল", "বিশ্বকাপ", "আইপিএল",
                "বিপিএল", "খেলোয়াড়", "খেলাধুলা", "গোল",
                "অলিম্পিক", "ক্রিকেটার", "টুর্নামেন্ট",
                "ম্যাচ", "রান", "উইকেট", "ব্যাট", "বোলিং",
                "sports", "football", "cricket", "match",
                "player", "olympic", "tournament", "goal",
                "tennis", "championship"
            ]
        },
        {
            category: "শিক্ষা",
            words: [
                "শিক্ষা", "বিশ্ববিদ্যালয়", "শিক্ষার্থী",
                "পরীক্ষা", "ভর্তি", "এসএসসি", "এইচএসসি",
                "শিক্ষক", "পাঠ্যবই", "স্কুল", "কলেজ",
                "শিক্ষামন্ত্রী", "শিক্ষাপ্রতিষ্ঠান",
                "education", "student", "university",
                "school", "college", "admission", "exam"
            ]
        },
        {
            category: "আন্তর্জাতিক",
            words: [
                "যুক্তরাষ্ট্র", "আমেরিকা", "ইসরায়েল",
                "ইরান", "জাতিসংঘ", "ইউক্রেন", "রাশিয়া",
                "চীন", "আন্তর্জাতিক", "মধ্যপ্রাচ্য",
                "বিদেশ", "পাকিস্তান", "ব্রিটেন",
                "ফ্রান্স", "জার্মানি", "জাপান",
                "ভারত", "নেপাল", "শ্রীলঙ্কা",
                "international", "world news", "foreign",
                "united states", "global", "world"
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
        .replace(/&#(\d+);/g, (_, n) => {
            try {
                return String.fromCodePoint(Number(n));
            } catch {
                return "";
            }
        })
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
            try {
                return String.fromCodePoint(parseInt(n, 16));
            } catch {
                return "";
            }
        })
        .replace(/\s+/g, " ")
        .trim();
}

// ===================================
// IMAGE EXTRACTION
// ===================================

function getImage(item) {
    let image = "";

    if (item.enclosure?.url) {
        image = item.enclosure.url;
    }

    if (!image && item["media:content"]) {
        const media = item["media:content"];

        if (media.$?.url) {
            image = media.$.url;
        } else if (media.url) {
            image = media.url;
        }
    }

    if (!image && item["media:thumbnail"]) {
        const thumbnail = item["media:thumbnail"];

        if (thumbnail.$?.url) {
            image = thumbnail.$.url;
        } else if (thumbnail.url) {
            image = thumbnail.url;
        }
    }

    if (!image) {
        const html =
            item["content:encoded"] ||
            item.content ||
            item.description ||
            "";

        const match = String(html).match(
            /<img[^>]+src=["']([^"']+)["']/i
        );

        if (match) {
            image = match[1];
        }
    }

    try {
        const url = new URL(image);

        if (
            url.protocol === "https:" ||
            url.protocol === "http:"
        ) {
            return url.href;
        }
    } catch (error) {
        // Invalid image URL
    }

    return "";
}

// ===================================
// DUPLICATE CHECK
// ===================================

function isDuplicate(sourceUrl, title) {
    return db.prepare(`
        SELECT id
        FROM news
        WHERE source_url = ?
           OR title = ?
        LIMIT 1
    `).get(sourceUrl, title);
}

// ===================================
// LOAD RSS FEED
// ===================================

async function loadFeed(feed) {
    try {
        const result = await parser.parseURL(feed.url);
        let saved = 0;

        for (const item of (result.items || [])) {
            const title = cleanHTML(item.title || "");
            const sourceUrl = String(item.link || "").trim();

            if (!title || !sourceUrl) continue;

            // Validate article link
            try {
                const url = new URL(sourceUrl);

                if (
                    url.protocol !== "http:" &&
                    url.protocol !== "https:"
                ) {
                    continue;
                }
            } catch {
                continue;
            }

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

            if (isDuplicate(sourceUrl, title)) {
                continue;
            }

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
// REFRESH ALL RSS
// ===================================

let isLoadingFeeds = false;

async function refreshAllFeeds() {
    if (isLoadingFeeds) {
        console.log("RSS update already running.");
        return;
    }

    isLoadingFeeds = true;

    console.log("Checking RSS News...");

    try {
        await Promise.allSettled(
            feeds.map(feed => loadFeed(feed))
        );

        console.log("RSS Update Finished!");

    } catch (error) {
        console.error("RSS Refresh Error:", error.message);

    } finally {
        isLoadingFeeds = false;
    }
}

// ===================================
// STATUS API
// ===================================

app.get("/api/status", (req, res) => {
    try {
        const total = db.prepare(
            "SELECT COUNT(*) AS total FROM news"
        ).get();

        res.json({
            status: "Online",
            website: "দেশের খবর ২৪",
            totalNews: total.total,
            rssSources: feeds.length,
            updating: isLoadingFeeds,
            message: "Desher Khobor 24 Server Running!"
        });

    } catch (error) {
        res.status(500).json({
            status: "Error",
            message: error.message
        });
    }
});

// ===================================
// GET NEWS API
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
        console.error("News API Error:", error);

        res.status(500).json({
            error: "News load failed"
        });
    }
});

// ===================================
// MANUAL RSS REFRESH API
// ===================================

app.post("/api/refresh-news", (req, res) => {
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
// MANUAL NEWS PUBLISH API
// ===================================

app.post("/api/news", (req, res) => {
    try {
        const { title, category, content, image } = req.body;

        if (!title || !category || !content) {
            return res.status(400).json({
                error: "Title, category and content required."
            });
        }

        const result = db.prepare(`
            INSERT INTO news (
                title,
                category,
                content,
                image,
                source
            )
            VALUES (?, ?, ?, ?, ?)
        `).run(
            String(title).trim(),
            String(category).trim(),
            String(content).trim(),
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
            error: "News publish failed."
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
    console.log(` Server Port: ${PORT}`);
    console.log("--------------------------------");

    // Initial news update
    refreshAllFeeds();

    // Update RSS feeds every 10 minutes
    setInterval(
        refreshAllFeeds,
        10 * 60 * 1000
    );
});
