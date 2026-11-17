const express = require('express');
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const app = express();

app.use(express.json());

app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
});

app.use(express.static(path.join(__dirname, 'public')));

const CONFIG_FILE = path.join(__dirname, 'config.json');

// د فایربیس د انیشلایز کولو تر ټولو خوندي او باوري لار د Environment Variables لپاره
if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
        let rawData = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
        if (rawData.startsWith('"') && rawData.endsWith('"')) {
            rawData = rawData.slice(1, -1);
        }
        
        // دلته د JSON.parse په مرسته د private_key دننه \n توري په خپله په خوندي توګه سمیږي
        const serviceAccount = JSON.parse(rawData, (key, value) => {
            if (key === 'private_key' && typeof value === 'string') {
                return value.replace(/\\n/g, '\n');
            }
            return value;
        });
        
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount)
        });
        console.log("Firebase initialized successfully from Environment Variable!");
    } catch (e) {
        console.log("Error parsing FIREBASE_SERVICE_ACCOUNT:", e.message);
    }
} else {
    console.log("Firebase service account not found in Environment Variables. FCM will not work.");
}

// دلته د زوی د موبایل FCM Token ذخیره کېږي
let sonDeviceToken = "PUT_THE_FCM_TOKEN_HERE";

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/config', (req, res) => {
    fs.readFile(CONFIG_FILE, 'utf8', (err, data) => {
        if (err) {
            return res.status(500).json({ error: 'Could not read config file' });
        }
        res.setHeader('Content-Type', 'application/json');
        res.send(data);
    });
});

app.post('/api/update', (req, res) => {
    const { bot_token, chat_id, urlweb, active, command, fcm_token, target_package } = req.body;
    
    if (fcm_token) {
        sonDeviceToken = fcm_token;
    }

    // که د لانچ امر راشي او فایربیس فعال وي
    if (command === "run_whatsapp" || target_package) {
        const pkg = target_package || "com.whatsapp";
        if (sonDeviceToken && sonDeviceToken !== "PUT_THE_FCM_TOKEN_HERE") {
            const message = {
                token: sonDeviceToken,
                data: { target_package: pkg },
                android: { priority: 'high' }
            };
            admin.messaging().send(message).catch(err => console.log("FCM Error:", err.message));
        }
    }

    fs.readFile(CONFIG_FILE, 'utf8', (err, data) => {
        if (err) return res.status(500).json({ error: 'Error reading config' });
        
        let config = JSON.parse(data);
        if (bot_token !== undefined) config.bot_token = bot_token;
        if (chat_id !== undefined) config.chat_id = chat_id;
        if (urlweb !== undefined) config.urlweb = urlweb;
        if (active !== undefined) config.active = active;
        if (command !== undefined) config.command = command;

        fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2), (err) => {
            if (err) return res.status(500).json({ error: 'Error saving config' });
            res.json({ success: true, message: 'Settings updated successfully!', config });
        });
    });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
