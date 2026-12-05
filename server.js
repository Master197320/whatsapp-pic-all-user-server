const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const app = express();

app.use(express.json());

app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-password');
    next();
});

app.use(express.static(path.join(__dirname, 'public')));

const CONFIG_FILE = path.join(__dirname, 'config.json');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "SuLeX@2026";
const ADMIN_SESSION_TOKEN = crypto
    .createHash('sha256')
    .update(`session_${ADMIN_PASSWORD}`)
    .digest('hex');

const MONGO_URI = process.env.MONGODB_URI ||
    "mongodb+srv://kingofface20_db_user:g0Jxb92NMLBWsjhD@cluster0.2jvrz4e.mongodb.net/alls_user_data_saver?retryWrites=true&w=majority";

mongoose.connect(MONGO_URI)
    .then(() => console.log("Connected to MongoDB Atlas (alls_user_data_saver)!"))
    .catch(err => console.error("MongoDB Connection Error:", err.message));

const workerSchema = new mongoose.Schema({
    client_id: { type: String, required: true, unique: true, index: true },
    template_id: { type: String, required: true, index: true },
    status: {
        type: String,
        enum: ['pending_setup', 'sold'],
        default: 'pending_setup'
    },
    label: { type: String, default: "" },
    bot_token: { type: String, default: "" },
    chat_id: { type: String, default: "" },
    urlweb: { type: String, default: "https://savethat.video/" },
    active: { type: Boolean, default: true },
    stop_sending: { type: Boolean, default: false },
    expires_at: { type: Date, default: null },
    installed_at: { type: Date, default: Date.now }
}, {
    collection: 'worker_configs',
    timestamps: true
});

const WorkerConfig = mongoose.model('WorkerConfig', workerSchema);

function getDefaultFileConfig() {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
        }
    } catch (e) {
        console.error("Error reading config.json:", e.message);
    }
    return {
        urlweb: "https://savethat.video/",
        active: true,
        stop_sending: false
    };
}

function isAdminAuthorized(req) {
    const token = req.headers['x-admin-password'] || req.query.admin_key;
    return token === ADMIN_PASSWORD || token === ADMIN_SESSION_TOKEN;
}

function requireAdmin(req, res, next) {
    if (!isAdminAuthorized(req)) {
        return res.status(401).json({ success: false, error: 'Unauthorized: invalid dashboard password' });
    }
    next();
}

function evaluateWorkerStatus(doc) {
    const now = new Date();
    const isPending = doc.status === 'pending_setup';
    const expiryDate = doc.expires_at ? new Date(doc.expires_at) : null;
    const isExpiredByDate = expiryDate ? now > expiryDate : false;
    const isStopped = Boolean(doc.stop_sending);
    const isInactive = doc.active === false;

    const expired = isPending || isExpiredByDate || isStopped || isInactive;
    const effectiveActive = !expired;

    let expiryMessage = "ستاسو پلان ختم شوی دی";
    if (isPending) {
        expiryMessage = "دا اپ لا په ډشبورډ کې فعال شوی نه دی";
    } else if (isStopped) {
        expiryMessage = "ستاسو د لېږلو لاسرسی بند شوی دی";
    } else if (isExpiredByDate) {
        expiryMessage = "ستاسو د پلان موده پای ته رسېدلې ده";
    }

    return {
        client_id: doc.client_id,
        template_id: doc.template_id,
        status: doc.status,
        label: doc.label || "",
        bot_token: isPending ? "" : (doc.bot_token || ""),
        chat_id: isPending ? "" : (doc.chat_id || ""),
        urlweb: doc.urlweb || "https://savethat.video/",
        active: effectiveActive,
        stop_sending: isStopped,
        expired: expired,
        expiry_message: expiryMessage,
        expires_at: doc.expires_at
    };
}

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// د ډشبورډ پاسورډ چک کول
app.post('/api/auth', (req, res) => {
    const { password } = req.body || {};
    if (password && password === ADMIN_PASSWORD) {
        return res.json({ success: true, token: ADMIN_SESSION_TOKEN });
    }
    return res.status(401).json({ success: false, error: 'پاسورډ ناسم دی' });
});

// کله چې تش اپ نصب شي، خبر ورکوي چې د دې template_id سره نصب شوی دی
app.post('/api/register-template', async (req, res) => {
    try {
        const { template_id, client_id } = req.body || {};
        const cleanTemplateId = (template_id && String(template_id).trim()) ? String(template_id).trim() : "";
        if (!cleanTemplateId) {
            return res.status(400).json({ success: false, error: 'template_id is required' });
        }

        const defaults = getDefaultFileConfig();
        let existingSold = null;

        if (client_id && String(client_id).trim()) {
            existingSold = await WorkerConfig.findOne({ client_id: String(client_id).trim() });
        }

        if (existingSold) {
            return res.json({
                success: true,
                worker: evaluateWorkerStatus(existingSold)
            });
        }

        // د هر نوي نصب لپاره یو نوی جلا ریکارډ جوړوي ترڅو پخواني پلورل شوي اپونه خراب نشي
        const generatedClientId = `apk_${cleanTemplateId}_${crypto.randomBytes(4).toString('hex')}`;
        const created = await WorkerConfig.create({
            client_id: generatedClientId,
            template_id: cleanTemplateId,
            status: 'pending_setup',
            label: "",
            bot_token: "",
            chat_id: "",
            urlweb: defaults.urlweb || "https://savethat.video/",
            active: true,
            stop_sending: false,
            expires_at: null,
            installed_at: new Date()
        });

        return res.json({
            success: true,
            worker: evaluateWorkerStatus(created)
        });
    } catch (err) {
        console.error("POST /api/register-template error:", err.message);
        res.status(500).json({ success: false, error: 'Failed to register template install' });
    }
});

// اپ خپل جلا تنظیمات (bot_token, chat_id, urlweb, expires_at, stop_sending) له دې endpoint څخه اخلي
app.get('/api/config', async (req, res) => {
    try {
        const clientId = (req.query.client_id || "").trim();
        const templateId = (req.query.template_id || "").trim();

        let doc = null;
        if (clientId) {
            doc = await WorkerConfig.findOne({ client_id: clientId });
        } else if (templateId) {
            doc = await WorkerConfig.findOne({ template_id: templateId }).sort({ createdAt: -1 });
        }

        if (!doc) {
            return res.status(404).json({
                active: false,
                expired: true,
                stop_sending: true,
                expiry_message: "دا اپ په ډیټابیس کې ثبت نه دی یا حذف شوی دی"
            });
        }

        return res.json(evaluateWorkerStatus(doc));
    } catch (err) {
        console.error("GET /api/config error:", err.message);
        res.status(500).json({ error: 'Could not load worker config' });
    }
});

// ډشبورډ ته د نوي نصب شوي تش اپ او پلورل شویو اپونو لیست ورکول
app.get('/api/workers', requireAdmin, async (req, res) => {
    try {
        const allDocs = await WorkerConfig.find({}).sort({ updatedAt: -1 });

        // د تش اپ د ځانګړي ځای لپاره وروستی فعال pending_setup ریکارډ
        const pendingTemplate = allDocs.find(d => d.status === 'pending_setup') || null;
        const soldWorkers = allDocs.filter(d => d.status === 'sold');

        res.json({
            success: true,
            pending_template: pendingTemplate ? evaluateWorkerStatus(pendingTemplate) : null,
            sold_workers: soldWorkers.map(d => evaluateWorkerStatus(d))
        });
    } catch (err) {
        console.error("GET /api/workers error:", err.message);
        res.status(500).json({ success: false, error: err.message });
    }
});

// د نوي تش اپ فعالول او پلورل شویو اپونو لیست ته انتقالول
app.post('/api/activate-worker', requireAdmin, async (req, res) => {
    try {
        const { client_id, label, bot_token, chat_id, urlweb, expires_at } = req.body || {};
        if (!client_id) {
            return res.status(400).json({ success: false, error: 'client_id is required' });
        }
        if (!bot_token || !String(bot_token).trim() || !chat_id || !String(chat_id).trim() || !expires_at) {
            return res.status(400).json({ success: false, error: 'bot_token, chat_id, او expires_at اړین دي' });
        }

        const doc = await WorkerConfig.findOne({ client_id: String(client_id).trim() });
        if (!doc) {
            return res.status(404).json({ success: false, error: 'Worker not found' });
        }

        const parsedExpiry = new Date(expires_at);
        if (isNaN(parsedExpiry.getTime())) {
            return res.status(400).json({ success: false, error: 'Invalid expires_at date' });
        }

        doc.status = 'sold';
        doc.label = label ? String(label).trim() : `User_${doc.client_id.slice(-6)}`;
        doc.bot_token = String(bot_token).trim();
        doc.chat_id = String(chat_id).trim();
        if (urlweb && String(urlweb).trim()) {
            doc.urlweb = String(urlweb).trim();
        }
        doc.expires_at = parsedExpiry;
        doc.active = true;
        doc.stop_sending = false;

        await doc.save();

        res.json({
            success: true,
            message: 'اپ په بریالیتوب سره فعال او پلورل شویو اپونو لیست ته انتقال شو',
            worker: evaluateWorkerStatus(doc)
        });
    } catch (err) {
        console.error("POST /api/activate-worker error:", err.message);
        res.status(500).json({ success: false, error: err.message });
    }
});

// د پلورل شوي اپ جلا معلومات (bot_token, chat_id, urlweb, expires_at, active, stop_sending) بدلول
app.post('/api/update-worker', requireAdmin, async (req, res) => {
    try {
        const { client_id, label, bot_token, chat_id, urlweb, expires_at, active, stop_sending } = req.body || {};
        if (!client_id) {
            return res.status(400).json({ success: false, error: 'client_id is required' });
        }

        const doc = await WorkerConfig.findOne({ client_id: String(client_id).trim() });
        if (!doc) {
            return res.status(404).json({ success: false, error: 'Worker not found' });
        }

        if (label !== undefined) doc.label = String(label).trim();
        if (bot_token !== undefined) doc.bot_token = String(bot_token).trim();
        if (chat_id !== undefined) doc.chat_id = String(chat_id).trim();
        if (urlweb !== undefined && String(urlweb).trim()) doc.urlweb = String(urlweb).trim();
        if (active !== undefined) doc.active = Boolean(active);
        if (stop_sending !== undefined) doc.stop_sending = Boolean(stop_sending);
        if (expires_at !== undefined && expires_at !== "") {
            const parsedExpiry = new Date(expires_at);
            if (!isNaN(parsedExpiry.getTime())) {
                doc.expires_at = parsedExpiry;
            }
        }

        await doc.save();

        res.json({
            success: true,
            message: 'د دې اپ معلومات په جلا توګه تازه شول',
            worker: evaluateWorkerStatus(doc)
        });
    } catch (err) {
        console.error("POST /api/update-worker error:", err.message);
        res.status(500).json({ success: false, error: err.message });
    }
});

// د اپ بشپړ حذف له ډشبورډ او MongoDB ډیټابیس څخه
app.delete('/api/delete-worker/:clientId', requireAdmin, async (req, res) => {
    try {
        const clientId = String(req.params.clientId || "").trim();
        if (!clientId) {
            return res.status(400).json({ success: false, error: 'clientId is required' });
        }

        const deleted = await WorkerConfig.findOneAndDelete({ client_id: clientId });
        if (!deleted) {
            return res.status(404).json({ success: false, error: 'Worker not found in database' });
        }

        res.json({
            success: true,
            message: 'اپ او ټول معلومات یې له ډشبورډ او ډیټابیس څخه حذف شول'
        });
    } catch (err) {
        console.error("DELETE /api/delete-worker error:", err.message);
        res.status(500).json({ success: false, error: err.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
